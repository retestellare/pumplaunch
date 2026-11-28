import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import {
  Keypair,
  Networks,
  Transaction,
  TransactionBuilder,
  hash,
} from 'npm:@stellar/stellar-sdk@17.1.0';
import { Buffer } from 'node:buffer';

// Direct messages are private to the two wallets in the conversation. The
// records themselves are admin-only, so every read and write comes through
// here, and only after the caller proves it holds the wallet it claims: the
// wallet signs a short message (SEP-53) that is verified on each request.

const ADDRESS_RE = /^G[A-Z2-7]{55}$/;
const PAGE = 100;
const MAX_BODY = 2000;

// A wallet that cannot sign a plain message signs a small transaction instead:
// one empty-data operation from that wallet, signed but never submitted, so no
// funds move. Only that shape is accepted, so no real payment can be reused as
// a proof of ownership.
const TX_PROOF_NAME = 'pl-inbox';

function messageProofIsValid(wallet: string, proof: any): boolean {
  if (!proof || typeof proof.message !== 'string' || typeof proof.signature !== 'string') return false;

  let body: any;
  try {
    body = JSON.parse(proof.message);
  } catch {
    return false;
  }
  if (!body || body.purpose !== 'inbox' || body.wallet !== wallet) return false;
  if (!body.exp || Date.now() > Number(body.exp)) return false;

  try {
    const digest = hash(Buffer.from(`Stellar Signed Message:\n${proof.message}`, 'utf8'));
    return Keypair.fromPublicKey(wallet).verify(digest, Buffer.from(proof.signature, 'base64'));
  } catch {
    return false;
  }
}

function transactionProofIsValid(wallet: string, proof: any): boolean {
  if (!proof || typeof proof.xdr !== 'string') return false;
  if (!proof.exp || Date.now() > Number(proof.exp)) return false;

  try {
    const tx = TransactionBuilder.fromXDR(proof.xdr, Networks.PUBLIC);
    if (!(tx instanceof Transaction)) return false;
    if (tx.source !== wallet) return false;

    const ops: any[] = tx.operations || [];
    if (ops.length !== 1) return false;
    if (ops[0]?.type !== 'manageData' || ops[0]?.name !== TX_PROOF_NAME) return false;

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

function proofIsValid(wallet: string, proof: any): boolean {
  if (!ADDRESS_RE.test(wallet || '')) return false;
  if (proof?.kind === 'tx') return transactionProofIsValid(wallet, proof);
  return messageProofIsValid(wallet, proof);
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const payload = await req.json().catch(() => ({}));
    const action = payload?.action;
    const wallet = String(payload?.wallet || '');

    if (!action) return Response.json({ error: 'action is required' }, { status: 400 });
    if (!ADDRESS_RE.test(wallet)) return Response.json({ error: 'A valid wallet is required' }, { status: 400 });
    if (!proofIsValid(wallet, payload?.proof)) {
      return Response.json({ error: 'This wallet has not unlocked the inbox on this device' }, { status: 401 });
    }

    const db = base44.asServiceRole.entities;
    const MESSAGES = db.DirectMessage;
    const other = String(payload?.other || '');

    switch (action) {
      case 'threads': {
        const [sent, received] = await Promise.all([
          MESSAGES.filter({ from_wallet: wallet }, '-created_date', PAGE),
          MESSAGES.filter({ to_wallet: wallet }, '-created_date', PAGE),
        ]);
        return Response.json({ sent: sent || [], received: received || [] });
      }

      case 'conversation': {
        if (!ADDRESS_RE.test(other)) {
          return Response.json({ error: 'A valid conversation wallet is required' }, { status: 400 });
        }
        const [mine, theirs] = await Promise.all([
          MESSAGES.filter({ from_wallet: wallet, to_wallet: other }, '-created_date', PAGE),
          MESSAGES.filter({ from_wallet: other, to_wallet: wallet }, '-created_date', PAGE),
        ]);
        return Response.json({ mine: mine || [], theirs: theirs || [] });
      }

      case 'unread': {
        const count = await MESSAGES.count({ to_wallet: wallet, read: false });
        return Response.json({ count: count || 0 });
      }

      case 'markRead': {
        if (!ADDRESS_RE.test(other)) {
          return Response.json({ error: 'A valid conversation wallet is required' }, { status: 400 });
        }
        await MESSAGES.updateMany(
          { from_wallet: other, to_wallet: wallet, read: false },
          { $set: { read: true } }
        );
        return Response.json({ ok: true });
      }

      case 'accept': {
        if (!ADDRESS_RE.test(other)) {
          return Response.json({ error: 'A valid conversation wallet is required' }, { status: 400 });
        }
        await MESSAGES.updateMany(
          { from_wallet: other, to_wallet: wallet, is_request: true },
          { $set: { is_request: false, read: true } }
        );
        return Response.json({ ok: true });
      }

      case 'send': {
        if (!ADDRESS_RE.test(other)) return Response.json({ error: 'A valid recipient is required' }, { status: 400 });
        if (other === wallet) return Response.json({ error: 'You cannot message yourself' }, { status: 400 });
        const text = String(payload?.body || '').trim();
        if (!text) return Response.json({ error: 'A message body is required' }, { status: 400 });

        // The first message a stranger sends is a request: it waits in its own
        // tab until the receiver answers it. Someone the receiver follows writes
        // straight into the inbox.
        const [known, prior] = await Promise.all([
          db.Follow.count({ from_wallet: other, to_wallet: wallet }),
          MESSAGES.count({ from_wallet: wallet, to_wallet: other }),
        ]);
        const message = await MESSAGES.create({
          from_wallet: wallet,
          to_wallet: other,
          body: text.slice(0, MAX_BODY),
          is_request: !(known > 0) && !(prior > 0),
        });
        return Response.json({ message });
      }

      default:
        return Response.json({ error: 'Unknown action' }, { status: 400 });
    }
  } catch (error) {
    return Response.json({ error: error?.message || 'Message request failed' }, { status: 500 });
  }
}