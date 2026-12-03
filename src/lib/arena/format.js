// Arena number shapes: balances stay readable at any size, and a 24h change is
// always signed so a player can tell a climb from a slide at a glance.
export function fmtAmount(n) {
  const v = parseFloat(n) || 0;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  if (v >= 1) return v.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return v.toLocaleString(undefined, { maximumFractionDigits: 6 });
}

// A purse in dollars. The ladder pays cents, so the small ones keep a third
// decimal instead of rounding away to zero.
export function fmtUsd(n) {
  const v = Number(n) || 0;
  return `$${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 3 })}`;
}

export function fmtChange(n) {
  if (n == null || isNaN(n)) return '—';
  const v = Number(n);
  return `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
}

export function changeTone(n) {
  if (n == null || isNaN(n)) return 'text-white/30';
  return Number(n) >= 0 ? 'text-[#10B981]' : 'text-[#ff4d6d]';
}

export const DIFFICULTY_LABEL = ['Easy', 'Medium', 'Hard', 'Brutal', 'Nightmare'];