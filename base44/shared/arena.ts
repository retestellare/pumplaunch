// The arena's rules live here so the boss ladder, the entry cost and the weekly
// window can be tuned in one place. The client never decides a boss's numbers:
// every session carries the figures this module produced.

export type Boss = {
  level: number;
  name: string;
  hp: number;
  damage: number;
  interval: number;
  prize: number;
  entry: number;
  color: string;
};

// One boss per win: a player who has beaten three this week meets the fourth.
// The stake and the purse stay in token-sized amounts: a level costs 10 to 50
// to enter and pays 20 up to 150, so a win is worth twice the stake and the
// ladder never inflates the economy.
export const BOSSES: Boss[] = [
  { level: 1, name: 'MEGA WHALE', hp: 900, damage: 11, interval: 2800, prize: 20, entry: 10, color: '#ef4444' },
  { level: 2, name: 'RUG PULLER', hp: 1250, damage: 14, interval: 2500, prize: 40, entry: 20, color: '#f97316' },
  { level: 3, name: 'GAS GOBBLER', hp: 1650, damage: 17, interval: 2300, prize: 70, entry: 30, color: '#a855f7' },
  { level: 4, name: 'LIQUIDATOR', hp: 2100, damage: 20, interval: 2100, prize: 100, entry: 40, color: '#06b6d4' },
  { level: 5, name: 'BEAR KING', hp: 2600, damage: 24, interval: 1900, prize: 150, entry: 50, color: '#e11d48' },
];

export const ENTRY_AMOUNT = BOSSES[0].entry;
export const BATTLE_SECONDS = 60;
// Three losses per wallet per rolling 24 hours. Only a defeat counts — a win, a
// cash out, or a run left saved between bosses costs nothing, so a player on a
// good streak keeps fighting.
export const DAILY_LOSS_LIMIT = 3;
// A run that ends in defeat still pays half the bank it built.
export const DEFEAT_PAYOUT_PERCENT = 50;
// Every payout leaves the pool wallet, so one run can never be worth more than
// this whatever a record says. The ladder tops out well below it (380 for a run
// that starts at level 1), so the ceiling only ever catches corrupt data.
export const MAX_RUN_PAYOUT = 500;

// The most a run starting at this level can bank: the purses of the boss it faces
// and every boss above it. The pool must hold this much before a player is
// allowed to pay an entry for the run.
export function runMaxBank(startLevel: number): number {
  const from = Math.max(1, Math.floor(startLevel || 1));
  return BOSSES.filter((b) => b.level >= from).reduce((sum, b) => sum + b.prize, 0);
}

export function defeatPayout(bank: number, levelsBeaten: number): number {
  if (!levelsBeaten || !bank || bank <= 0) return 0;
  return Math.floor(bank * (DEFEAT_PAYOUT_PERCENT / 100));
}
// A win must at least take a couple of seconds and deal the boss's whole health
// bar in damage; anything faster or lighter is not a real fight.
export const MIN_WIN_SECONDS = 3;

export function bossFor(defeated: number): Boss {
  const index = Math.min(Math.max(Math.floor(defeated || 0), 0), BOSSES.length - 1);
  return BOSSES[index];
}

// What the client is allowed to know about the boss before the fight starts.
export function publicBoss(boss: Boss) {
  return {
    level: boss.level,
    name: boss.name,
    hp: boss.hp,
    damage: boss.damage,
    interval: boss.interval,
    prize: boss.prize,
    entry: boss.entry,
    color: boss.color,
  };
}

// ISO week (UTC), so the rankings reset on Monday everywhere at once.
export function weekKey(date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

type Trade = any;

async function fetchTrades(url: string): Promise<Trade[]> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return [];
    const data = await res.json();
    return data?._embedded?.records || [];
  } catch {
    return [];
  }
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// The token's own 24h move, read from the fills the same way the app's market
// screens do, so the trending bonus matches the percentage a player sees.
export async function liveChangePct(code: string, issuer: string): Promise<number | null> {
  const type = code.length <= 4 ? 'credit_alphanum4' : 'credit_alphanum12';
  const side = `asset_type=${type}&asset_code=${encodeURIComponent(code)}&asset_issuer=${encodeURIComponent(issuer)}`;
  const [base, counter] = await Promise.all([
    fetchTrades(`https://horizon.stellar.org/trades?base_${side}&counter_asset_type=native&limit=20&order=desc`),
    fetchTrades(`https://horizon.stellar.org/trades?counter_${side}&base_asset_type=native&limit=20&order=desc`),
  ]);

  const cutoff = Date.now() - 86400000;
  const prices = [...base, ...counter]
    .filter((t) => new Date(t.ledger_close_time).getTime() >= cutoff)
    .sort((a, b) => new Date(a.ledger_close_time).getTime() - new Date(b.ledger_close_time).getTime())
    .map((t) => {
      const n = parseFloat(t.price?.n);
      const d = parseFloat(t.price?.d);
      if (!n || !d) return 0;
      const isTokenBase = t.base_asset_code === code && t.base_asset_issuer === issuer;
      return isTokenBase ? n / d : d / n;
    })
    .filter((p) => p > 0);

  if (prices.length < 2) return null;
  const half = Math.max(1, Math.floor(prices.length / 2));
  const start = median(prices.slice(0, half));
  const end = median(prices.slice(-half));
  if (!start) return null;
  return ((end - start) / start) * 100;
}