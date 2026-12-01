import { StellarWalletsKit, ensureKitInit } from './walletKit';
import { NETWORK_PASSPHRASE, StellarSdk, server } from './stellar';

// The server only acts for a wallet that proves it is held on this device: the
// wallet signs a short, free message (SEP-53). The proof is cached per purpose,
// so a wallet signs once a week instead of on every request.
//
// Not every wallet can sign a plain message: Opera and several mobile wallets
// answer stellar_signMessage with "Missing or invalid request() method". When one
// cannot, it signs a small transaction instead — one empty-data operation, never
// submitted, so nothing moves and no fee is charged.

const PROOF_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CANCELLED = /reject|declin|cancel|denied|abort/i;
const keyFor = (wallet, purpose) => `pl_proof_${purpose}_${wallet}`;
// Must match txProofName() in the backend's shared wallet proof.
const txNameFor = (purpose) => `pl-${purpose}`.slice(0, 64);

export function cachedProof(wallet, purpose) {
  if (!wallet) return null;
  try {
    const raw = localStorage.getItem(keyFor(wallet, purpose));
    if (!raw) return null;
    const proof = JSON.parse(raw);
    if (proof?.kind === 'tx') {
      if (!proof.xdr || !proof.exp || Date.now() > Number(proof.exp)) return null;
      return proof;
    }
    if (!proof?.message || !proof?.signature) return null;
    const body = JSON.parse(proof.message);
    if (body?.wallet !== wallet || body?.purpose !== purpose) return null;
    if (!body?.exp || Date.now() > Number(body.exp)) return null;
    return proof;
  } catch {
    return null;
  }
}

async function signTransactionProof(wallet, purpose, exp) {
  let account;
  try {
    account = await server.loadAccount(wallet);
  } catch {
    throw new Error('This wallet has no Stellar account yet, so it cannot sign the proof.');
  }
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      StellarSdk.Operation.manageData({
        name: txNameFor(purpose),
        value: `${purpose}:${Date.now()}`,
      })
    )
    .setTimeout(300)
    .build();

  const { signedTxXdr } = await StellarWalletsKit.signTransaction(tx.toXDR(), {
    address: wallet,
    networkPassphrase: NETWORK_PASSPHRASE,
  });
  if (!signedTxXdr) throw new Error('The wallet did not return a signature');
  return { kind: 'tx', xdr: signedTxXdr, exp };
}

export async function signProof(wallet, purpose) {
  if (!wallet) throw new Error('Connect a wallet first');
  ensureKitInit();

  const exp = Date.now() + PROOF_TTL_MS;
  const message = JSON.stringify({ app: 'pumplaunch', purpose, wallet, exp });

  let proof;
  try {
    const result = await StellarWalletsKit.signMessage(message, { address: wallet });
    const signature = result?.signedMessage;
    if (!signature) throw new Error('The wallet did not return a signature');
    proof = { message, signature, exp };
  } catch (err) {
    // Closing the wallet prompt means the user said no: stop here rather than
    // opening a second prompt they did not ask for.
    if (CANCELLED.test(err?.message || '')) throw err;
    proof = await signTransactionProof(wallet, purpose, exp);
  }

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