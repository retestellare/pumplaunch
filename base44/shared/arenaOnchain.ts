// ─────────────────────────────────────────────────────────────────────────────
// The arena's on-chain side: the entry payment a player makes in the token they
// fight with, and the payout the pool wallet sends back. Both sides are read from
// Horizon, so a client can never claim a run it did not pay for and can never be
// paid twice for the same one.
//
// The pool is the app's own funded wallet. Its secret never leaves the backend:
// it is read here, signs the payout, and nothing else ever sees it.
// ─────────────────────────────────────────────────────────────────────────────
import * as StellarSdk from 'npm:@stellar/stellar-sdk@17.1.0';
import { secrets } from 'base44:runtime';
import { HORIZON_URL } from './plunch.ts';

// An entry payment older than this is not accepted: a run is paid for now, not
// with a transaction found on the chain last week.
export const ENTRY_TX_MAX_AGE_MS = 30 * 60 * 1000;
export const HASH_RE = /^[0-9a-f]{64}$/;

export function poolKeypair() {
  return StellarSdk.Keypair.fromSecret(secrets.get('PUMPLAUNCH_FUNDER_SECRET'));
}

export function poolAddress(): string {
  return poolKeypair().publicKey();
}

export function assetLine(account: any, code: string, issuer: string) {
  return (
    (account?.balances || []).find(
      (b: any) => b.asset_code === code && b.asset_issuer === issuer
    ) || null
  );
}

export async function loadAccount(address: string) {
  const res = await fetch(`${HORIZON_URL}/accounts/${address}`, {
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Stellar is not answering right now — try again.');
  return res.json();
}

// The line a wallet needs to hold this token, and what is on it.
export async function walletLine(address: string, code: string, issuer: string) {
  const account = await loadAccount(address);
  if (!account) return { account: null, line: null, balance: 0 };
  const line = assetLine(account, code, issuer);
  return { account, line, balance: line ? parseFloat(line.balance) : 0 };
}

// The pool pays every run out of its own balance, so it must be able to cover the
// whole run before anyone is allowed to buy into it.
export async function poolReadiness(code: string, issuer: string, required: number) {
  const account = await loadAccount(poolAddress());
  if (!account) return { ok: false, balance: 0, reason: 'The arena pool wallet is not funded yet.' };
  const line = assetLine(account, code, issuer);
  if (!line) {
    return { ok: false, balance: 0, reason: `The arena pool has no ${code} trustline yet.` };
  }
  const balance = parseFloat(line.balance);
  if (!(balance >= required)) {
    // Purses are fractional, so a shortfall keeps its decimals.
    const show = (n: number) => (n >= 1 ? n.toFixed(2) : String(Number(n.toFixed(7))));
    return {
      ok: false,
      balance,
      reason: `The arena pool holds ${show(balance)} ${code} — it needs ${show(required)} to cover this run's prizes.`,
    };
  }
  return { ok: true, balance, reason: null };
}

// One entry payment, checked against the chain: it succeeded, it came from the
// player's own wallet, it went to the pool, and it carried at least the entry
// amount of exactly this asset (code and issuer, case preserved).
export async function verifyEntryPayment({
  hash,
  wallet,
  code,
  issuer,
  minAmount,
  pool,
}: {
  hash: string;
  wallet: string;
  code: string;
  issuer: string;
  minAmount: number;
  pool: string;
}) {
  if (!HASH_RE.test(hash)) return { ok: false, amount: 0, error: 'That payment reference is not valid.' };

  const txRes = await fetch(`${HORIZON_URL}/transactions/${hash}`, {
    signal: AbortSignal.timeout(8000),
  });
  if (txRes.status === 404) {
    return { ok: false, amount: 0, error: 'That payment is not on Stellar yet — try again in a moment.' };
  }
  if (!txRes.ok) throw new Error('Stellar is not answering right now — try again.');
  const tx = await txRes.json();

  if (!tx.successful) return { ok: false, amount: 0, error: 'That entry payment did not go through.' };
  if (tx.source_account !== wallet) {
    return { ok: false, amount: 0, error: 'The entry must be paid from the wallet that fights.' };
  }
  const age = Date.now() - new Date(tx.created_at).getTime();
  if (!(age <= ENTRY_TX_MAX_AGE_MS)) {
    return { ok: false, amount: 0, error: 'That payment is too old — send a new entry.' };
  }

  const opsRes = await fetch(`${HORIZON_URL}/transactions/${hash}/operations?limit=20`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!opsRes.ok) throw new Error('Stellar is not answering right now — try again.');
  const ops = (await opsRes.json())?._embedded?.records || [];

  const payment = ops.find(
    (op: any) =>
      op.type === 'payment' &&
      op.from === wallet &&
      op.to === pool &&
      op.asset_code === code &&
      op.asset_issuer === issuer
  );
  if (!payment) {
    return { ok: false, amount: 0, error: `That payment is not an arena entry in ${code}.` };
  }
  const amount = parseFloat(payment.amount);
  if (!(amount >= minAmount)) {
    return { ok: false, amount, error: `The entry for this boss is ${minAmount} ${code}.` };
  }
  return { ok: true, amount, error: null };
}

// A payment the pool already made to this wallet, read from the chain. Used to
// settle a payout whose submit answer never arrived: an unknown outcome is never
// a reason to pay twice.
export async function payoutLanded({
  code,
  issuer,
  destination,
  sinceMs,
}: {
  code: string;
  issuer: string;
  destination: string;
  sinceMs: number;
}) {
  try {
    const server = new StellarSdk.Horizon.Server(HORIZON_URL);
    const from = poolAddress();
    const page = await server.payments().forAccount(destination).order('desc').limit(20).call();
    return (
      (page?.records || []).find(
        (op: any) =>
          op.type === 'payment' &&
          op.from === from &&
          op.asset_code === code &&
          op.asset_issuer === issuer &&
          new Date(op.created_at).getTime() >= sinceMs
      ) || null
    );
  } catch {
    return null;
  }
}

// Sends the prize from the pool wallet. Two submissions landing in the same
// ledger collide on the pool's sequence number, and a sequence conflict means the
// payment never applied, so it is safe to rebuild once.
export async function sendArenaPayout({
  code,
  issuer,
  destination,
  amount,
  memo,
}: {
  code: string;
  issuer: string;
  destination: string;
  amount: number;
  memo: string;
}) {
  const server = new StellarSdk.Horizon.Server(HORIZON_URL);
  const funder = poolKeypair();
  const asset = new StellarSdk.Asset(code, issuer);

  const build = (source: any) =>
    new StellarSdk.TransactionBuilder(source, {
      fee: StellarSdk.BASE_FEE,
      networkPassphrase: StellarSdk.Networks.PUBLIC,
    })
      .addOperation(
        StellarSdk.Operation.payment({
          destination,
          asset,
          amount: Number(amount).toFixed(7),
        })
      )
      .addMemo(StellarSdk.Memo.text(memo.slice(0, 28)))
      .setTimeout(180)
      .build();

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const source = await server.loadAccount(funder.publicKey());
      const transaction = build(source);
      transaction.sign(funder);
      const result = await server.submitTransaction(transaction);
      return { hash: result.hash, error: null, unknown: false };
    } catch (error: any) {
      const codes = error?.response?.data?.extras?.result_codes;
      if (codes?.transaction === 'tx_bad_seq' && attempt === 0) continue;
      // Horizon answered and refused: nothing moved. No answer at all (timeout,
      // dropped connection) means the payment may still land — the caller keeps
      // the claim pending and settles it from the chain later.
      const unknown = !error?.response;
      return {
        hash: null,
        error: codes?.operations?.[0] || codes?.transaction || error?.message || 'The payout failed',
        unknown,
      };
    }
  }
  return { hash: null, error: 'The payout could not be submitted', unknown: true };
}