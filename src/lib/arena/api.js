import { base44 } from '@/api/base44Client';
import { getProof } from '@/lib/walletProof';
import { ENTRY_COST, FALLBACK_BOSS } from './bosses';

// Every arena call goes through here: one place for the wallet proof the server
// requires before it records a battle, and one place that turns a failed call
// into a message the player can read.
async function call(name, payload) {
  const res = await base44.functions.invoke(name, payload);
  const data = res?.data || {};
  if (data.error) throw new Error(data.error);
  return data;
}

export async function arenaStatus(wallet) {
  if (!wallet) return { boss: FALLBACK_BOSS, defeated: 0, entry_amount: ENTRY_COST, reset_at: null, saved_run: null };
  try {
    return await call('arenaBattle', { action: 'status', wallet });
  } catch {
    return { boss: FALLBACK_BOSS, defeated: 0, entry_amount: ENTRY_COST, reset_at: null, saved_run: null };
  }
}

// What the run will cost and where the entry goes, checked before the wallet
// opens: the pool must be able to honour the run, and the wallet must hold it.
export async function arenaPreflight({ wallet, token }) {
  const proof = await getProof(wallet, 'arena');
  return call('arenaBattle', {
    action: 'preflight',
    wallet,
    proof,
    token_code: token.asset_code,
    token_id: token.id || '',
  });
}

// The run opens only against a payment the server can find on the chain.
export async function startBattle({ wallet, token, entryTxHash }) {
  const proof = await getProof(wallet, 'arena');
  return call('arenaBattle', {
    action: 'start',
    wallet,
    proof,
    token_code: token.asset_code,
    token_id: token.id || '',
    entry_tx_hash: entryTxHash,
  });
}

export async function finishBattle({ wallet, sessionId, summary }) {
  const proof = await getProof(wallet, 'arena');
  return call('arenaBattle', {
    action: 'finish',
    wallet,
    proof,
    session_id: sessionId,
    boss_hp: summary.bossHp,
    player_hp: summary.playerHp,
    elapsed: summary.elapsed,
    damage_dealt: summary.damage,
  });
}

// Pushes the same run on to the next boss, bank intact.
export async function continueRun({ wallet, sessionId }) {
  const proof = await getProof(wallet, 'arena');
  return call('arenaBattle', { action: 'continue', wallet, proof, session_id: sessionId });
}

// Ends the run at its full bank; the payout is then claimed like any other.
export async function cashOutRun({ wallet, sessionId }) {
  const proof = await getProof(wallet, 'arena');
  return call('arenaBattle', { action: 'cash_out', wallet, proof, session_id: sessionId });
}

export async function claimBattleReward({ wallet, sessionId }) {
  const proof = await getProof(wallet, 'arena');
  return call('claimBattleReward', { wallet, proof, session_id: sessionId });
}