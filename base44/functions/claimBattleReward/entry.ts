import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { ADDRESS_RE, proofIsValid } from '../../shared/walletProof.ts';

// Claiming a battle reward records the claim against the session and nothing
// else: the arena is tracked-only, so no tokens move and no transaction is
// signed. The transfer that will one day back this call plugs in exactly here.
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
    if (session.reward_status === 'claimed') {
      return Response.json({ error: 'This payout was already claimed' }, { status: 400 });
    }

    const patch = {
      reward_status: 'claimed',
      claimed_at: new Date().toISOString(),
    };
    await db.BattleSession.update(session.id, patch);

    return Response.json({
      session: { ...session, ...patch },
      reward: {
        amount: session.reward_amount || 0,
        token_code: session.token_code,
        mode: 'tracked',
      },
    });
  } catch (error) {
    return Response.json({ error: error?.message || 'Claiming the reward failed' }, { status: 500 });
  }
}