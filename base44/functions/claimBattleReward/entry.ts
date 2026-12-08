import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { ADDRESS_RE, proofIsValid } from '../../shared/walletProof.ts';
import { roundTokens, runCapTokens } from '../../shared/arena.ts';
import { acquireLock, releaseLock } from '../../shared/plunch.ts';
import {
  payoutLanded,
  poolReadiness,
  sendArenaPayout,
  walletLine,
} from '../../shared/arenaOnchain.ts';

// Claiming a battle reward pays it out for real: the prize leaves the arena pool
// wallet for the player's wallet in the token they fought with. One claim takes
// the session before a single unit moves, so a payout can never be made twice,
// and an unanswered submit is settled from the chain instead of being paid again.

// The pool pays one reward at a time: two payouts racing for the same sequence
// number would only make each other retry.
const LOCK_KEY = 'arena-pool';
const DAY_MS = 24 * 60 * 60 * 1000;
// A wallet is free to make, so the ceiling on what the pool pays is app-wide:
// whatever identities open runs, this much XLM worth leaves it in a day.
const MAX_DAILY_PAYOUT_XLM = 10;
const rows = (found: any): any[] => (Array.isArray(found) ? found : found?.items || []);

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const payload = await req.json().catch(() => ({}));
    const wallet = String(payload?.wallet || '');
    const sessionId = String(payload?.session_id || '');

    if (!ADDRESS_RE.test(wallet)) {
      return Response.json({ error: 'Connect a wallet to claim' }, { status: 400 });
    }
    if (!sessionId) return Response.json({ error: 'A battle is required' }, { status: 400 });
    if (!proofIsValid(wallet, payload?.proof, 'arena')) {
      return Response.json({ error: 'This wallet has not unlocked the arena on this device' }, { status: 401 });
    }

    const db = base44.asServiceRole.entities;
    const session = await db.BattleSession.get(sessionId).catch(() => null);
    if (!session) return Response.json({ error: 'Battle not found' }, { status: 404 });
    if (session.wallet_address !== wallet) {
      return Response.json({ error: 'That battle belongs to another wallet' }, { status: 403 });
    }
    if (session.demo) {
      return Response.json({ error: 'Demo battles do not pay a reward' }, { status: 400 });
    }
    // A run pays out either when it was cashed out whole or when it ended in
    // defeat with a half-bank consolation; a live run has nothing to claim yet.
    if (session.status !== 'won' && session.status !== 'lost') {
      return Response.json({ error: 'This run has not ended yet' }, { status: 400 });
    }
    if (!(session.reward_amount > 0) || session.reward_status === 'none') {
      return Response.json({ error: 'This run has no payout to claim' }, { status: 400 });
    }

    const code = String(session.token_code || '');
    const amount = Math.min(roundTokens(session.reward_amount), runCapTokens(session.price_xlm));

    // An already-paid run answers with the payment it made: a second claim is a
    // receipt, never a second transfer.
    if (session.reward_status === 'claimed') {
      return Response.json({
        session,
        reward: {
          amount: session.reward_amount || 0,
          token_code: code,
          mode: 'onchain',
          tx_hash: session.reward_tx_hash || '',
        },
        already: true,
      });
    }

    // The issuer decides which asset is paid: the run records it, and older runs
    // are matched back to their listing.
    let issuer = String(session.token_issuer || '');
    if (!issuer) {
      const byId = session.token_id ? await db.Token.get(session.token_id).catch(() => null) : null;
      const listed = byId || rows(await db.Token.filter({ asset_code: code }, '-created_date', 1))[0] || null;
      issuer = String(listed?.issuer || '');
    }
    if (!issuer) {
      return Response.json({ error: 'This token is no longer listed, so it cannot be paid out.' }, { status: 400 });
    }

    const holder = `${session.id}:${Date.now()}`;
    const lockId = await acquireLock(base44, LOCK_KEY, holder);
    if (!lockId) {
      return Response.json(
        { error: 'The arena pool is paying another reward — tap claim again in a moment.' },
        { status: 409 }
      );
    }

    try {
      // A previous attempt that never got an answer may already have landed. The
      // chain is the authority: if the payment is there, the run is settled.
      if (session.reward_status === 'pending_payout') {
        const since = new Date(session.claimed_at || session.updated_date || session.created_date).getTime();
        const landed = await payoutLanded({
          code,
          issuer,
          destination: wallet,
          sinceMs: since - 60 * 1000,
        });
        if (landed) {
          const patch = {
            reward_status: 'claimed',
            reward_tx_hash: landed.transaction_hash,
            claimed_at: new Date().toISOString(),
          };
          const updated = await db.BattleSession.update(session.id, patch);
          return Response.json({
            session: { ...session, ...patch, ...(updated || {}) },
            reward: { amount, token_code: code, mode: 'onchain', tx_hash: patch.reward_tx_hash },
          });
        }
      }

      // Both ends must be ready before the claim is taken: the player needs the
      // line to receive the token, the pool the balance to send it.
      const { line } = await walletLine(wallet, code, issuer);
      if (!line) {
        return Response.json(
          { error: `Add a ${code} trustline to your wallet to receive this payout.` },
          { status: 400 }
        );
      }
      const pool = await poolReadiness(code, issuer, amount);
      if (!pool.ok) {
        return Response.json({ error: pool.reason }, { status: 400 });
      }

      // The day's payout budget is app-wide, not per wallet: a farm of free
      // wallets cannot take more from the pool than the app pays in a day.
      const since = new Date(Date.now() - DAY_MS).toISOString();
      const paidToday = rows(
        await db.BattleSession.filter(
          { reward_status: { $in: ['claimed', 'pending_payout'] }, claimed_at: { $gte: since } },
          { limit: 200 }
        )
      ).reduce(
        (sum, paid) => sum + (Number(paid.reward_amount) || 0) * (Number(paid.price_xlm) || 0),
        0
      );
      if (paidToday + amount * (Number(session.price_xlm) || 0) > MAX_DAILY_PAYOUT_XLM) {
        return Response.json(
          { error: 'The arena pool has paid its daily limit — try again after 24 hours.' },
          { status: 429 }
        );
      }

      // The claim is taken before anything moves: only the request that flips the
      // record sends a payment, so one run can never be paid twice.
      const taken = await db.BattleSession.updateMany(
        { id: session.id, reward_status: { $in: ['eligible', 'pending_payout'] } },
        { $set: { reward_status: 'pending_payout', claimed_at: new Date().toISOString() } }
      );
      if (!taken || taken.updated !== 1) {
        return Response.json({ error: 'This payout was already claimed.' }, { status: 409 });
      }

      const sent = await sendArenaPayout({
        code,
        issuer,
        destination: wallet,
        amount,
        memo: `arena-${String(session.id).slice(-8)}`,
      });

      if (sent.hash) {
        const patch = {
          reward_status: 'claimed',
          reward_tx_hash: sent.hash,
          claimed_at: new Date().toISOString(),
        };
        const updated = await db.BattleSession.update(session.id, patch);
        return Response.json({
          session: { ...session, ...patch, ...(updated || {}) },
          reward: { amount, token_code: code, mode: 'onchain', tx_hash: sent.hash },
        });
      }

      // No answer from Horizon: the payment may still land, so the claim stays
      // pending and the next attempt settles it from the chain.
      if (sent.unknown) {
        return Response.json({
          pending: true,
          message: 'The payout is on its way — Stellar has not confirmed it yet. Tap claim again in a moment.',
          session: { ...session, reward_status: 'pending_payout' },
          reward: { amount, token_code: code, mode: 'onchain', tx_hash: '' },
        });
      }

      // A definite refusal: nothing moved, so the claim goes back to the player.
      await db.BattleSession.update(session.id, { reward_status: 'eligible' }).catch(() => {});
      return Response.json({ error: `The payout failed: ${sent.error}` }, { status: 502 });
    } finally {
      await releaseLock(base44, LOCK_KEY, lockId, holder);
    }
  } catch (error: any) {
    return Response.json({ error: error?.message || 'Claiming the reward failed' }, { status: 500 });
  }
}