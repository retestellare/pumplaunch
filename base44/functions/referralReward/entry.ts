import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import * as StellarSdk from 'npm:@stellar/stellar-sdk@17.1.0';
import { proofIsValid } from '../../shared/walletProof.ts';
import {
  HORIZON_URL,
  acquireLock,
  plunchBalance,
  plunchLine,
  plunchPrice,
  readParked,
  releaseLock,
  sendPlunch,
  waitForPayout,
} from '../../shared/plunch.ts';

// Each completed invitation is worth 1 XLM of PLUNCH, paid to BOTH wallets: the
// inviter and the member who joined with the link.
const REWARD_XLM = 1;
const LOCK_KEY = 'plunch-referral';
const HISTORY_LIMIT = 30;
const MAX_CREDITS = 100;
// One inviter can only earn so many times: a wallet that can invite without limit
// is the shape of a drain on the payout pool.
const MAX_INVITES_PER_REFERRER = 20;
// A per-referrer cap is only as strong as the referrer list, which a caller can
// rotate through wallets it made itself. This ceiling is app-wide and counts
// both sides of every invitation — invitee credits included — so whatever
// identity a caller invents, no more than this many credits are created a day.
const MAX_REWARD_ROWS_PER_DAY = 24;
// What those credits may actually pay out in a day, in XLM of reward value: the
// same app-wide ceiling the faucet keeps.
const MAX_DAILY_PAYOUT_XLM = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

const reply = (body, status = 200) => Response.json(body, { status });

// The X account a profile claims, read the way the faucet reads it. A profile row
// is free to create, so the handle — the app's identity signal for payouts — is
// what makes an invitation real, and one handle can earn only once.
function xHandleOf(profile) {
  const clean = String(profile?.x_handle || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '')
    .replace(/^@+/, '')
    .trim();
  return /^[A-Za-z0-9_]{1,15}$/.test(clean) ? clean.toLowerCase() : '';
}

// Wallet-signed rewards: this endpoint has no app-user session to scope by, so the
// credits are read and written with the service role and are the only authority
// on who has been paid. Clients read their own state through this endpoint.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const action = ['status', 'sync', 'claim', 'confirm'].includes(body.action) ? body.action : 'status';
    const address = String(body.wallet_address || '').trim();

    if (!StellarSdk.StrKey.isValidEd25519PublicKey(address)) {
      return reply({ error: 'Connect a valid Stellar wallet to continue.' }, 400);
    }

    // Every action here speaks for a wallet, and the payouts are real: the wallet
    // must prove it is held by the caller before anything is read, credited or
    // sent. Without it a caller could read another wallet's history or have
    // credits created for a wallet it does not control.
    if (!proofIsValid(address, body.proof, 'rewards')) {
      return reply({ error: 'Sign with your wallet to use the rewards.' }, 401);
    }

    const funder = StellarSdk.Keypair.fromSecret(secrets.get('PUMPLAUNCH_FUNDER_SECRET'));
    const server = new StellarSdk.Horizon.Server(HORIZON_URL);
    const rewardsApi = base44.asServiceRole.entities.ReferralReward;
    const referralsApi = base44.asServiceRole.entities.Referral;

    // ── status: the accumulated balance and the history behind it ────────────
    if (action === 'status') {
      const history = await rewardsApi.filter(
        { wallet_address: address },
        { sort: '-created_date', limit: HISTORY_LIMIT }
      );
      const rows = history?.items || [];
      const credited = rows.filter((row) => row.status === 'credited');
      const plunch = Math.floor(credited.reduce((sum, row) => sum + (Number(row.plunch) || 0), 0));
      const invited = await referralsApi.count({ referrer_wallet: address });
      const price = await plunchPrice(server);

      let account = null;
      try {
        account = await server.loadAccount(address);
      } catch {
        account = null;
      }
      const line = account ? plunchLine(account) : null;
      // A payout parked for a wallet before this change is still that wallet's
      // money: it is counted here so it can be claimed instead of stranded.
      const parkedBalance = await readParked(server, address);

      return reply({
        plunch: plunch + (parkedBalance ? parkedBalance.amount : 0),
        price,
        target_xlm: REWARD_XLM,
        invited: Number(invited) || 0,
        trustline: Boolean(line) && line.is_authorized !== false,
        balance: account ? plunchBalance(account) : 0,
        rewards: rows.map((row) => ({
          id: row.id,
          side: row.side,
          referred_wallet: row.referred_wallet,
          plunch: row.plunch,
          status: row.status,
          created_date: row.created_date,
          tx_hash: row.tx_hash || '',
        })),
      });
    }

    // ── sync: both sides are credited once the invited profile is complete ───
    if (action === 'sync') {
      // The invitation is written here, never by the browser: it exists only
      // because the wallet that arrived through the link has just proved it is
      // held by the caller. Referral records are not creatable from the app.
      const referrer = String(body.referrer_wallet || '').trim();
      if (StellarSdk.StrKey.isValidEd25519PublicKey(referrer) && referrer !== address) {
        const captured = await referralsApi.filter({ referred_wallet: address }, { limit: 1 });
        if (!captured?.items?.length) {
          await referralsApi.create({
            referrer_wallet: referrer,
            referred_wallet: address,
            source: 'link',
            verified: false,
          });
        }
      }

      const invitedPage = await referralsApi.filter(
        { referred_wallet: address },
        { sort: '-created_date', limit: 5 }
      );
      const invitations = invitedPage?.items || [];
      if (!invitations.length) return reply({ invited: false, completed: false, credited: 0 });

      const profilePage = await base44.asServiceRole.entities.Profile.filter(
        { wallet_address: address },
        { limit: 1 }
      );
      const profile = profilePage?.items?.[0];
      // A named profile is what counts: asking for an avatar too meant members
      // who joined and set a name were never credited.
      const completed = Boolean(profile && String(profile.display_name || '').trim());
      if (!completed) return reply({ invited: true, completed: false, credited: 0 });

      // A name alone is not a person: profile rows are free to create, so the
      // wallet must also carry the X account the faucet already treats as its
      // identity signal, and that handle can earn only once.
      const handle = xHandleOf(profile);
      if (!handle) return reply({ invited: true, completed: true, credited: 0, x_required: true });
      const handleUsed = await referralsApi.count({ invitee_handle: handle, verified: true });
      if (Number(handleUsed) > 0) return reply({ invited: true, completed: true, credited: 0 });

      // One invitation, one credit for each side — however often this runs.
      const already = await rewardsApi.filter({ referred_wallet: address, side: 'invitee' }, { limit: 1 });
      if (already?.items?.length) return reply({ invited: true, completed: true, credited: 0 });

      // One app-wide ceiling covers every credit, on either side, so rotating
      // referrer or invitee wallets cannot reopen the pool.
      const since = new Date(Date.now() - DAY_MS).toISOString();
      const creditedToday = await rewardsApi.count({ created_date: { $gte: since } });
      if (Number(creditedToday) >= MAX_REWARD_ROWS_PER_DAY) {
        return reply({ invited: true, completed: true, credited: 0, capped: true });
      }

      const price = await plunchPrice(server);
      if (!(price > 0)) {
        return reply({ error: 'The PLUNCH market price cannot be read right now. Try again in a moment.' }, 503);
      }
      const amount = Math.floor(REWARD_XLM / price);
      if (amount < 1) {
        return reply({ error: 'The referral reward cannot be priced right now. Try again in a moment.' }, 503);
      }

      let credited = 0;
      for (const invitation of invitations) {
        if (!invitation.referrer_wallet || invitation.referrer_wallet === address) continue;
        const invitedSoFar = await rewardsApi.count({
          wallet_address: invitation.referrer_wallet,
          side: 'inviter',
        });
        if (Number(invitedSoFar) >= MAX_INVITES_PER_REFERRER) continue;
        const base = {
          referred_wallet: address,
          plunch: amount,
          xlm_value: REWARD_XLM,
          status: 'credited',
        };
        await rewardsApi.create({ ...base, wallet_address: invitation.referrer_wallet, side: 'inviter' });
        await rewardsApi.create({ ...base, wallet_address: address, side: 'invitee' });
        if (!invitation.verified) {
          await referralsApi.update(invitation.id, { verified: true, invitee_handle: handle });
        }
        credited = amount;
        break;
      }
      return reply({ invited: true, completed: true, credited, price });
    }

    // ── confirm: the wallet reports the transaction the parked balance left in ─
    if (action === 'confirm') {
      const txHash = String(body.tx_hash || '').trim();
      if (txHash) {
        await rewardsApi.updateMany(
          { wallet_address: address, status: 'paid', tx_hash: '' },
          { $set: { tx_hash: txHash } }
        );
      }
      return reply({ ok: true });
    }

    // ── claim: everything credited so far leaves in one payout ───────────────
    const holder = crypto.randomUUID();
    const lockId = await acquireLock(base44, LOCK_KEY, holder);
    if (!lockId) {
      return reply({ error: 'A payout is going out right now. Try again in a moment.' }, 429);
    }

    try {
      let account;
      try {
        account = await server.loadAccount(address);
      } catch {
        return reply({ error: 'This wallet has no activity on Stellar mainnet yet.' }, 400);
      }
      const line = plunchLine(account);
      const trustline = Boolean(line) && line.is_authorized !== false;

      // A balance already parked for this wallet IS this payout: it is handed
      // back so the wallet claims it in one approval, and nothing new is parked.
      const parked = await readParked(server, address);
      if (parked) {
        return reply({
          amount: parked.amount,
          trustline_required: !trustline,
          claimable_balance_id: parked.id,
        });
      }

      const creditedPage = await rewardsApi.filter(
        { wallet_address: address, status: 'credited' },
        { sort: 'created_date', limit: MAX_CREDITS }
      );
      const credited = creditedPage?.items || [];
      const total = Math.floor(credited.reduce((sum, row) => sum + (Number(row.plunch) || 0), 0));
      if (total < 1) {
        return reply({ error: 'Nothing to request yet — invite a member first.' }, 400);
      }

      // Without the PLUNCH line the wallet adds it in one approval and asks
      // again, so the payout goes out as a plain payment straight into the
      // wallet instead of as a pending balance to claim later.
      if (!trustline) {
        return reply({ amount: total, needs_trustline: true, trustline_required: true });
      }

      // What the app has already paid out today, in XLM of reward value. The
      // budget is app-wide, so a caller rotating through wallets it made itself
      // still cannot take more than the day allows.
      const since = new Date(Date.now() - DAY_MS).toISOString();
      const price = await plunchPrice(server);
      if (!(price > 0)) {
        return reply({ error: 'The PLUNCH market price cannot be read right now. Try again in a moment.' }, 503);
      }
      const paidToday = await rewardsApi.filter(
        { status: 'paid', paid_at: { $gte: since } },
        { limit: 200 }
      );
      const paidXlmToday = (paidToday?.items || []).reduce(
        (sum, row) => sum + (Number(row.xlm_value) || 0),
        0
      );
      const budget = Math.floor((MAX_DAILY_PAYOUT_XLM - paidXlmToday) / price);
      if (budget < 1) {
        return reply({ error: 'The referral pool has paid its daily limit — try again after 24 hours.' }, 429);
      }

      const pool = plunchBalance(await server.loadAccount(funder.publicKey()));
      const amount = Math.min(total, Math.floor(pool), budget);
      if (amount < 1) {
        return reply({ error: 'The PLUNCH reward pool is empty right now. Try again later.' }, 503);
      }

      // Only the credits this payout actually covers are closed, so a short pool
      // leaves the rest waiting instead of losing it.
      const covered = [];
      let running = 0;
      for (const row of credited) {
        const value = Number(row.plunch) || 0;
        if (running + value > amount) break;
        covered.push(row);
        running += value;
      }
      const sending = Math.floor(running);
      if (sending < 1) {
        return reply({ error: 'The PLUNCH reward pool is empty right now. Try again later.' }, 503);
      }

      const startedAt = Date.now();
      const payment = await sendPlunch({
        server,
        funder,
        destination: address,
        amount: sending,
        trustline: true,
        memo: 'PLUNCH referral reward',
      });

      // Horizon sometimes fails to answer a submit that in fact landed. The chain
      // is the authority: a payment from the app wallet inside this request is
      // this payout, whatever the submit answer said, and the credits are never
      // closed on a payment that did not happen.
      let txHash = payment.result?.hash || '';
      if (!txHash) {
        const landed = await waitForPayout(server, funder.publicKey(), address, startedAt);
        txHash = landed?.transaction_hash || '';
      }
      if (!txHash) {
        const codes = payment.failure?.response?.data?.extras?.result_codes;
        const detail = codes?.operations?.join(', ') || codes?.transaction || 'the network did not confirm it';
        return reply({ error: `The payout did not go through (${detail}). Nothing was sent.` }, 502);
      }

      const ids = covered.map((row) => row.id);
      if (ids.length) {
        await rewardsApi.updateMany(
          { id: { $in: ids } },
          { $set: { status: 'paid', tx_hash: txHash, paid_at: new Date().toISOString() } }
        );
      }

      return reply({
        amount: sending,
        tx_hash: txHash,
        paid_at: new Date().toISOString(),
      });
    } catch (error) {
      return reply({ error: error.message }, 502);
    } finally {
      await releaseLock(base44, LOCK_KEY, lockId, holder);
    }
  } catch (error) {
    return reply({ error: error.message }, 500);
  }
}