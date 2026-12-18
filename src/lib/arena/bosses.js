// Display fallback only: the arena server owns the real ladder and returns the
// boss with every status and session, so these figures are never authoritative.
export const FALLBACK_BOSS = {
  level: 1,
  name: 'MEGA WHALE',
  difficulty: 1,
  hp: 900,
  damage: 11,
  interval: 2800,
  entry_xlm: 0.001,
  prize_xlm: 0.002,
  entry: null,
  prize: null,
  color: '#ef4444',
};

// Every fight is valued at this much XLM, whatever the fighter's price.
export const ENTRY_XLM = FALLBACK_BOSS.entry_xlm;

// What an XLM figure is worth in a token, for showing the equivalent before the
// fight starts. The server does the same sum when it opens the run.
export function tokensForXlm(xlm, priceXlm) {
  if (!(xlm > 0) || !(priceXlm > 0)) return 0;
  return Math.max(0.0000001, Math.round((xlm / priceXlm) * 1e7) / 1e7);
}