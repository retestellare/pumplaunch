import { base44 } from '@/api/base44Client';
import { getProof } from '@/lib/walletProof';
import { ENTRY_XLM, FALLBACK_BOSS } from './bosses';

// Every arena call goes through here: one place for the wallet proof the server
// requires before it records a battle, and one place that turns a failed call
// into a message the player can read.
async function call(name, payload) {
  try {
    const res = await base44.functions.invoke(name, payload);
    const data = res?.data || {};
    if (data.error) throw new Error(data.error);
    return data;
  } catch (e) {
    // The server's own sentence reads better than a bare status code.
    const server = e?.response?.data?.error;
    throw new Error(server || e?.message || 'The arena did not answer — try again.');
  }
}

export async function arenaStatus(wallet) {
  if (!wallet) return { boss: FALLBACK_BOSS, defeated: 0, entry_amount: ENTRY_XLM, reset_at: null, saved_run: null };
  try {
    return await call('arenaBattle', { action: 'status', wallet });
  } catch {
    return { boss: FALLBACK_BOSS, defeated: 0, entry_amount: ENTRY_XLM, reset_at: null, saved_run: null };
  }
}

// Entry is free: the run opens on the server, and nothing leaves the wallet.
export async function startBattle({ wallet, token }) {
  const proof = await getProof(wallet, 'arena');
  return call('arenaBattle', {
    action: 'start',
    wallet,
    proof,
    token_code: token.asset_code,
    token_id: token.id || '',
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