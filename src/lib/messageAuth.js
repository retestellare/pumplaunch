import { StellarWalletsKit, ensureKitInit } from './walletKit';

// Direct messages are private: the server only answers for a wallet that proves
// it is held here. The wallet signs a short, free message (SEP-53, no
// transaction, no fee) and the proof is cached for this device, so a wallet
// signs once a week instead of on every read.

const PROOF_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const keyFor = (wallet) => `pl_inbox_proof_${wallet}`;

export function cachedProof(wallet) {
  if (!wallet) return null;
  try {
    const raw = localStorage.getItem(keyFor(wallet));
    if (!raw) return null;
    const proof = JSON.parse(raw);
    if (!proof?.message || !proof?.signature) return null;
    const body = JSON.parse(proof.message);
    if (body?.wallet !== wallet || !body?.exp || Date.now() > Number(body.exp)) return null;
    return proof;
  } catch {
    return null;
  }
}

export function hasProof(wallet) {
  return !!cachedProof(wallet);
}

export async function signInboxProof(wallet) {
  if (!wallet) throw new Error('Connect a wallet first');
  const message = JSON.stringify({
    app: 'pumplaunch',
    purpose: 'inbox',
    wallet,
    exp: Date.now() + PROOF_TTL_MS,
  });
  ensureKitInit();
  const result = await StellarWalletsKit.signMessage(message, { address: wallet });
  const signature = result?.signedMessage;
  if (!signature) throw new Error('The wallet did not return a signature');

  const proof = { message, signature };
  try {
    localStorage.setItem(keyFor(wallet), JSON.stringify(proof));
  } catch {
    /* a browser with storage blocked still reads this session's messages */
  }
  return proof;
}

export function forgetInboxProof(wallet) {
  if (!wallet) return;
  try {
    localStorage.removeItem(keyFor(wallet));
  } catch {
    /* nothing to clear */
  }
}