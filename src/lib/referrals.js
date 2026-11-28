// Referral links. A Stellar public key is the app's member id, so the link
// carries the inviter's wallet, and the invited member is credited to them the
// first time that wallet shows up in the app. The reward itself is decided and
// written by the backend function once the invited profile is complete.
import { rewardsRefUrl } from '@/lib/share';

const KEY = 'sp_referral';

export function isWallet(value) {
  return typeof value === 'string' && /^G[A-Z2-7]{55}$/.test(value.trim());
}

export function referralLink(wallet) {
  return rewardsRefUrl(wallet);
}

export function storedReferral() {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function clearReferral() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

// The link may be opened long before a wallet is connected, so the inviter is
// remembered until the invited member arrives with a wallet.
export function captureReferralFromUrl() {
  if (typeof window === 'undefined') return null;
  const ref = new URLSearchParams(window.location.search).get('ref');
  if (!isWallet(ref)) return null;
  try {
    window.localStorage.setItem(KEY, ref.trim());
  } catch {
    /* ignore */
  }
  return ref.trim();
}

// The invitation record is written by the rewards function, never by the browser:
// it only exists once the invited wallet has proved it is held by the caller.