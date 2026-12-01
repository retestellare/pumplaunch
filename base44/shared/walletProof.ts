// A wallet proves it is held by the caller by signing a short message (SEP-53):
// no transaction, no fee, nothing touches the chain. Functions that move real
// tokens have no app-user session to scope by, so this proof is the only thing
// that ties a request to the wallet address it names.
//
// Not every wallet can sign a plain message (Opera and several mobile wallets
// have no stellar_signMessage). When one cannot, it signs a small transaction
// instead: a single manageData operation from that wallet, signed but never
// submitted, so nothing moves and no fee is charged. Only that exact shape is
// accepted, so a real payment can never be replayed as a proof of ownership.
import { Keypair, Networks, Transaction, TransactionBuilder, hash } from 'npm:@stellar/stellar-sdk@17.1.0';
import { Buffer } from 'node:buffer';

export const ADDRESS_RE = /^G[A-Z2-7]{55}$/;

// The transaction proof is named after the purpose it proves, so a signature
// collected for one action cannot be replayed for another.
export function txProofName(purpose: string): string {
  return `pl-${purpose}`.slice(0, 64);
}

function messageProofIsValid(wallet: string, proof: any, purpose: string): boolean {
  if (!proof || typeof proof.message !== 'string' || typeof proof.signature !== 'string') return false;

  let body: any;
  try {
    body = JSON.parse(proof.message);
  } catch {
    return false;
  }
  if (!body || body.purpose !== purpose || body.wallet !== wallet) return false;
  if (!body.exp || Date.now() > Number(body.exp)) return false;

  try {
    const digest = hash(Buffer.from(`Stellar Signed Message:\n${proof.message}`, 'utf8'));
    return Keypair.fromPublicKey(wallet).verify(digest, Buffer.from(proof.signature, 'base64'));
  } catch {
    return false;
  }
}

export function transactionProofIsValid(wallet: string, proof: any, purpose: string): boolean {
  if (!proof || typeof proof.xdr !== 'string') return false;
  if (!proof.exp || Date.now() > Number(proof.exp)) return false;

  try {
    const tx = TransactionBuilder.fromXDR(proof.xdr, Networks.PUBLIC);
    if (!(tx instanceof Transaction)) return false;
    if (tx.source !== wallet) return false;

    const ops: any[] = tx.operations || [];
    if (ops.length !== 1) return false;
    if (ops[0]?.type !== 'manageData' || ops[0]?.name !== txProofName(purpose)) return false;

    const digest = tx.hash();
    const key = Keypair.fromPublicKey(wallet);
    return tx.signatures.some((sig: any) => {
      try {
        const bytes = sig?.signature?.toBytes?.() || sig?.signature || sig;
        if (!bytes) return false;
        return key.verify(digest, Buffer.from(bytes));
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

export function proofIsValid(wallet: string, proof: any, purpose: string): boolean {
  if (!ADDRESS_RE.test(wallet || '')) return false;
  if (proof?.kind === 'tx') return transactionProofIsValid(wallet, proof, purpose);
  return messageProofIsValid(wallet, proof, purpose);
}