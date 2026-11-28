import { StellarWalletsKit, ensureKitInit } from './walletKit';
import { NETWORK_PASSPHRASE, StellarSdk, server } from './stellar';

// Direct messages are private: the server only answers for a wallet that proves
// it is held here. The wallet signs a short, free message (SEP-53, no
// transaction, no fee) and the proof is cached for this device, so a wallet
// signs once a week instead of on every read.
//
// Not every wallet can sign a plain message. When one cannot, it signs a small
// transaction instead: it carries a single empty-data operation and is never
// sent, so nothing moves and no fee is charged.

const PROOF_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const TX_PROOF_NAME = 'pl-inbox';
const keyFor = (wallet) => `pl_inbox_proof_${wallet}`;
const CANCELLED = /reject|declin|cancel|denied|abort/i;

export function cachedProof(wallet) {
  if (!wallet) return null;
  try {
    const raw = localStorage.getItem(keyFor(wallet));
    if (!raw) return null;
    const proof = JSON.parse(raw);
    if (!proof?.exp || Date.now() > Number(proof.exp)) return null;
    if (proof.kind === 'tx') return proof.xdr ? proof : null;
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

// A transaction proof: one empty-data operation from this wallet, signed but
// never submitted. Every Stellar wallet can sign one.
async function signTransactionProof(wallet, exp) {
  const account = await server.loadAccount(wallet);
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      StellarSdk.Operation.manageData({
        name: TX_PROOF_NAME,
        value: `inbox:${Date.now()}`,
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

export async function signInboxProof(wallet) {
  if (!wallet) throw new Error('Connect a wallet first');
  ensureKitInit();

  const exp = Date.now() + PROOF_TTL_MS;
  const message = JSON.stringify({ app: 'pumplaunch', purpose: 'inbox', wallet, exp });

  let proof;
  try {
    const result = await StellarWalletsKit.signMessage(message, { address: wallet });
    if (!result?.signedMessage) throw new Error('The wallet did not return a signature');
    proof = { kind: 'message', message, signature: result.signedMessage, exp };
  } catch (err) {
    // Closing the wallet prompt means the user said no: stop here rather than
    // opening a second prompt they did not ask for.
    if (CANCELLED.test(err?.message || '')) throw err;
    proof = await signTransactionProof(wallet, exp);
  }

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