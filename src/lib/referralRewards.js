// The referral reward service. Everything that decides an amount or moves tokens
// happens in the backend function; the page only asks and shows what came back.
import { base44 } from '@/api/base44Client';
import { storedReferral } from '@/lib/referrals';
import { getProof } from '@/lib/walletProof';

// The backend only acts for a wallet that proves it is held here, so every call
// carries the wallet's signed proof (asked once, then cached on this device).
async function call(payload) {
  let proof;
  try {
    proof = await getProof(payload.wallet_address, 'rewards');
  } catch (err) {
    return { data: null, error: err?.message || 'The wallet did not sign the request.' };
  }
  try {
    const res = await base44.functions.invoke('referralReward', { ...payload, proof });
    return { data: res?.data ?? res, error: null };
  } catch (err) {
    const data = err?.response?.data;
    // Only real text is shown, never "[object Object]".
    const text = [data?.error, err?.message].find((v) => typeof v === 'string' && v.trim());
    return { data, error: text || 'The rewards service did not answer.' };
  }
}

export function referralStatus(wallet_address) {
  return call({ action: 'status', wallet_address });
}

// Records the inviter the wallet arrived through (the server writes the record)
// and credits any invitation of this wallet whose member has a complete profile.
export function syncReferralRewards(wallet_address) {
  return call({ action: 'sync', wallet_address, referrer_wallet: storedReferral() || '' });
}

export function requestReferralPayout(wallet_address) {
  return call({ action: 'claim', wallet_address });
}

export function confirmReferralPayout(wallet_address, tx_hash) {
  return call({ action: 'confirm', wallet_address, tx_hash });
}