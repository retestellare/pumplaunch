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
// The ladder keeps its own figures in units — a level costs 10 to 50 and pays 20
// up to 150 — but those units are priced in XLM, never in the fighter's tokens:
// one unit is a tenth of the 0.001 XLM entry, so level 1 costs 0.001 XLM and pays
// 0.002 whatever the token is worth, and an expensive fighter is no longer a
// jackpot for the pool.
export const ENTRY_XLM = 0.001;
const UNIT_XLM = ENTRY_XLM / 10;

export const BOSSES: Boss[] = [
  { level: 1, name: 'MEGA WHALE', hp: 900, damage: 11, interval: 2800, prize: 20, entry: 10, color: '#ef4444' },
  { level: 2, name: 'RUG PULLER', hp: 1250, damage: 14, interval: 2500, prize: 40, entry: 20, color: '#f97316' },
  { level: 3, name: 'GAS GOBBLER', hp: 1650, damage: 17, interval: 2300, prize: 70, entry: 30, color: '#a855f7' },
  { level: 4, name: 'LIQUIDATOR', hp: 2100, damage: 20, interval: 2100, prize: 100, entry: 40, color: '#06b6d4' },
  { level: 5, name: 'BEAR KING', hp: 2600, damage: 24, interval: 1900, prize: 150, entry: 50, color: '#e11d48' },
];

export const ENTRY_AMOUNT = ENTRY_XLM;
export const BATTLE_SECONDS = 60;
// Five levels per wallet per rolling 24 hours. Only a level actually beaten
// counts: a defeat, a timeout, a cash out or a run left saved costs nothing.
export const DAILY_LEVEL_LIMIT = 5;
// A run that ends in defeat still pays half the bank it built.
export const DEFEAT_PAYOUT_PERCENT = 50;
// A run's bank is capped at 1 XLM whatever the fighter's token is worth. At the
// cap the ladder stops and the player must cash out, then start again at level 1.
export const RUN_BANK_CAP_XLM = 1;
// Every payout leaves the pool wallet, so one run can never pay more than the
// bank cap holds, whatever a record says.
export const MAX_RUN_PAYOUT_XLM = RUN_BANK_CAP_XLM;

// Token amounts are recorded to Stellar's seven decimals: a 0.02 XLM purse in an
// expensive token is a fraction of a token, and flooring it would erase it.
export function roundTokens(n: number): number {
  const v = Number.isFinite(n) ? n : 0;
  return Math.round(v * 1e7) / 1e7;
}

// What `xlm` is worth in a token trading at `priceXlm` XLM each.
export function tokensForXlm(xlm: number, priceXlm: number): number {
  if (!(xlm > 0) || !(priceXlm > 0)) return 0;
  return Math.max(1e-7, roundTokens(xlm / priceXlm));
}

// The token ceiling for one run, so the XLM cap holds at any price.
export function runCapTokens(priceXlm: number): number {
  if (!(priceXlm > 0)) return Number.MAX_SAFE_INTEGER;
  return tokensForXlm(MAX_RUN_PAYOUT_XLM, priceXlm);
}

// The run bank's ceiling in the fighter's own tokens: 1 XLM at its live rate.
export function runBankCapTokens(priceXlm: number): number {
  if (!(priceXlm > 0)) return Number.MAX_SAFE_INTEGER;
  return tokensForXlm(RUN_BANK_CAP_XLM, priceXlm);
}

// The most a run starting at this level can bank: the purses of the boss it faces
// and every boss above it. The pool must hold this much before a player is
// allowed to pay an entry for the run.
export function runMaxBank(startLevel: number): number {
  const from = Math.max(1, Math.floor(startLevel || 1));
  return BOSSES.filter((b) => b.level >= from).reduce((sum, b) => sum + b.prize, 0);
}

export function defeatPayout(bank: number, levelsBeaten: number): number {
  if (!levelsBeaten || !bank || bank <= 0) return 0;
  return roundTokens(bank * (DEFEAT_PAYOUT_PERCENT / 100));
}
// A win must at least take a couple of seconds and deal the boss's whole health
// bar in damage; anything faster or lighter is not a real fight.
export const MIN_WIN_SECONDS = 3;

// The ladder cycles: every fight is a different boss, and once the fifth falls
// the next one is the first again, so a run never sits on one name for ever.
export function bossFor(defeated: number): Boss {
  const n = Math.floor(defeated || 0);
  const index = ((n % BOSSES.length) + BOSSES.length) % BOSSES.length;
  return BOSSES[index];
}

// How many days of fighting the ladder shows. A player's first day is level 1,
// the next day level 2, and so on; the label never exceeds this.
export const MAX_DIFFICULTY = 10;

// The same five bosses come back each day, a little tougher and worth a little
// more: their health climbs and their purse climbs with it, so a later day's
// fight lasts longer without ever becoming a one-hit loss. The difficulty level
// travels with the boss, so every screen can name the day it belongs to.
export function scaleBoss(boss: Boss, difficulty: number): Boss & { difficulty: number } {
  const d = Math.min(Math.max(Math.floor(difficulty || 1), 1), MAX_DIFFICULTY);
  const step = d - 1;
  return {
    ...boss,
    difficulty: d,
    hp: Math.round(boss.hp * (1 + 0.12 * step)),
    prize: Math.round(boss.prize * (1 + 0.2 * step)),
  };
}

// What the client is allowed to know about the boss before the fight starts.
// The XLM figures are the truth; the token amounts are those figures converted
// at the fighter's price, and stay null while no market price is known.
export function publicBoss(boss: Boss, priceXlm?: number | null) {
  const entryXlm = roundTokens(boss.entry * UNIT_XLM);
  const prizeXlm = roundTokens(boss.prize * UNIT_XLM);
  return {
    level: boss.level,
    name: boss.name,
    difficulty: (boss as any).difficulty || 1,
    hp: boss.hp,
    damage: boss.damage,
    interval: boss.interval,
    color: boss.color,
    entry_xlm: entryXlm,
    prize_xlm: prizeXlm,
    entry: priceXlm ? tokensForXlm(entryXlm, priceXlm) : null,
    prize: priceXlm ? tokensForXlm(prizeXlm, priceXlm) : null,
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
// Horizon wants the side on every asset parameter — base_asset_type,
// base_asset_code, base_asset_issuer. One missing prefix and it answers 400.
function assetQuery(prefix: string, code: string, issuer: string): string {
  const type = code.length <= 4 ? 'credit_alphanum4' : 'credit_alphanum12';
  return `${prefix}asset_type=${type}&${prefix}asset_code=${encodeURIComponent(code)}&${prefix}asset_issuer=${encodeURIComponent(issuer)}`;
}

export async function liveChangePct(code: string, issuer: string): Promise<number | null> {
  const [base, counter] = await Promise.all([
    fetchTrades(
      `https://horizon.stellar.org/trades?${assetQuery('base_', code, issuer)}&counter_asset_type=native&limit=20&order=desc`
    ),
    fetchTrades(
      `https://horizon.stellar.org/trades?${assetQuery('counter_', code, issuer)}&base_asset_type=native&limit=20&order=desc`
    ),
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

// The token's price in XLM: its newest fills, and failing that the middle of its
// XLM order book. A fight is valued in XLM and paid in tokens, so the server
// needs this rate before it can open a run or bank a purse.
export async function tokenPriceXlm(code: string, issuer: string): Promise<number | null> {
  const [base, counter] = await Promise.all([
    fetchTrades(
      `https://horizon.stellar.org/trades?${assetQuery('base_', code, issuer)}&counter_asset_type=native&limit=10&order=desc`
    ),
    fetchTrades(
      `https://horizon.stellar.org/trades?${assetQuery('counter_', code, issuer)}&base_asset_type=native&limit=10&order=desc`
    ),
  ]);
  const prices = [...base, ...counter]
    .sort((a, b) => new Date(b.ledger_close_time).getTime() - new Date(a.ledger_close_time).getTime())
    .slice(0, 6)
    .map((t) => {
      const n = parseFloat(t.price?.n);
      const d = parseFloat(t.price?.d);
      if (!n || !d) return 0;
      const isTokenBase = t.base_asset_code === code && t.base_asset_issuer === issuer;
      return isTokenBase ? n / d : d / n;
    })
    .filter((p) => p > 0);
  if (prices.length) return median(prices);

  // No fills yet: a pool can still hold XLM against the token, and its book
  // quotes a price a player can actually trade at.
  try {
    const [asks, bids] = await Promise.all([
      fetch(
        `https://horizon.stellar.org/order_book?${assetQuery('selling_', code, issuer)}&buying_asset_type=native&limit=5`,
        { signal: AbortSignal.timeout(6000) }
      ).then((r) => (r.ok ? r.json() : null)),
      fetch(
        `https://horizon.stellar.org/order_book?selling_asset_type=native&${assetQuery('buying_', code, issuer)}&limit=5`,
        { signal: AbortSignal.timeout(6000) }
      ).then((r) => (r.ok ? r.json() : null)),
    ]);
    const sell = parseFloat(asks?.bids?.[0]?.price) || 0; // XLM per token
    const buy = parseFloat(bids?.asks?.[0]?.price) || 0; // tokens per XLM
    const quoted = [sell, buy > 0 ? 1 / buy : 0].filter((p) => p > 0);
    if (!quoted.length) return null;
    return quoted.reduce((a, b) => a + b, 0) / quoted.length;
  } catch {
    return null;
  }
}