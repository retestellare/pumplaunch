// A wallet proves it is held by the caller by signing a short message (SEP-53):
// no transaction, no fee, nothing touches the chain. Functions that move real
// tokens have no app-user session to scope by, so this proof is the only thing
// that ties a request to the wallet address it names.
import { Keypair, hash } from 'npm:@stellar/stellar-sdk@17.1.0';
import { Buffer } from 'node:buffer';

export const ADDRESS_RE = /^G[A-Z2-7]{55}$/;

export function proofIsValid(wallet: string, proof: any, purpose: string): boolean {
  if (!ADDRESS_RE.test(wallet || '')) return false;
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