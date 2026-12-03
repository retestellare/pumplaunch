// Display fallback only: the arena server owns the real ladder and returns the
// boss with every status and session, so these figures are never authoritative.
// The purse is a dollar amount — the token amount arrives with the session, once
// the server has priced the fighter.
export const FALLBACK_BOSS = {
  level: 1,
  name: 'MEGA WHALE',
  hp: 900,
  damage: 11,
  interval: 2800,
  prize_usd: 0.01,
  prize: null,
  color: '#ef4444',
};

export const ENTRY_COST = 0;