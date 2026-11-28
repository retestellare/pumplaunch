import { StellarWalletsKit, ensureKitInit } from './walletKit';

// The server only acts for a wallet that proves it is held on this device: the
// wallet signs a short, free message (SEP-53). The proof is cached per purpose,
// so a wallet signs once a week instead of on every request.

const PROOF_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const keyFor = (wallet, purpose) => `pl_proof_${purpose}_${wallet}`;

export function cachedProof(wallet, purpose) {
  if (!wallet) return null;
  try {
    const raw = localStorage.getItem(keyFor(wallet, purpose));
    if (!raw) return null;
    const proof = JSON.parse(raw);
    if (!proof?.message || !proof?.signature) return null;
    const body = JSON.parse(proof.message);
    if (body?.wallet !== wallet || body?.purpose !== purpose) return null;
    if (!body?.exp || Date.now() > Number(body.exp)) return null;
    return proof;
  } catch {
    return null;
  }
}

export async function signProof(wallet, purpose) {
  if (!wallet) throw new Error('Connect a wallet first');
  const message = JSON.stringify({
    app: 'pumplaunch',
    purpose,
    wallet,
    exp: Date.now() + PROOF_TTL_MS,
  });
  ensureKitInit();
  const result = await StellarWalletsKit.signMessage(message, { address: wallet });
  const signature = result?.signedMessage;
  if (!signature) throw new Error('The wallet did not return a signature');

  const proof = { message, signature };
  try {
    localStorage.setItem(keyFor(wallet, purpose), JSON.stringify(proof));
  } catch {
    /* a browser with storage blocked still uses the proof for this request */
  }
  return proof;
}

export async function getProof(wallet, purpose) {
  return cachedProof(wallet, purpose) || signProof(wallet, purpose);
}