// The arena's rules live here so the boss ladder, the purse a run pays and the
// weekly window can be tuned in one place. The client never decides a boss's
// numbers: every session carries the figures this module produced.

export type Boss = {
  level: number;
  name: string;
  hp: number;
  damage: number;
  interval: number;
  prize_usd: number;
  color: string;
};

// Stellar carries seven decimals, so every purse is held to that same grid: an
// expensive token pays a fraction of one instead of a rounded-up whole.
export const STROOP_SCALE = 1e7;

// What a run is worth. The ladder is priced in dollars — the level-1 purse is one
// cent — so the pool pays the same whatever the fighting token trades at, and a
// hundred-dollar token pays a fraction of a token rather than a whole one.
export const BASE_USD_PER_RUN = 0.01;
// One boss per win: a player who has beaten three this week meets the fourth.
// The ladder keeps its old shape as multiples of the base purse, so a cleared run
// is worth about nineteen cents.
const PRIZE_STEPS = [1, 2, 3.5, 5, 7.5];

export const BOSSES: Boss[] = [
  {
    level: 1,
    name: 'MEGA WHALE',
    hp: 900,
    damage: 11,
    interval: 2800,
    prize_usd: BASE_USD_PER_RUN * PRIZE_STEPS[0],
    color: '#ef4444',
  },
  {
    level: 2,
    name: 'RUG PULLER',
    hp: 1250,
    damage: 14,
    interval: 2500,
    prize_usd: BASE_USD_PER_RUN * PRIZE_STEPS[1],
    color: '#f97316',
  },
  {
    level: 3,
    name: 'GAS GOBBLER',
    hp: 1650,
    damage: 17,
    interval: 2300,
    prize_usd: BASE_USD_PER_RUN * PRIZE_STEPS[2],
    color: '#a855f7',
  },
  {
    level: 4,
    name: 'LIQUIDATOR',
    hp: 2100,
    damage: 20,
    interval: 2100,
    prize_usd: BASE_USD_PER_RUN * PRIZE_STEPS[3],
    color: '#06b6d4',
  },
  {
    level: 5,
    name: 'BEAR KING',
    hp: 2600,
    damage: 24,
    interval: 1900,
    prize_usd: BASE_USD_PER_RUN * PRIZE_STEPS[4],
    color: '#e11d48',
  },
];

export const BATTLE_SECONDS = 60;
// Three losses per wallet per rolling 24 hours. Only a defeat counts — a win, a
// cash out, or a run left saved between bosses costs nothing, so a player on a
// good streak keeps fighting.
export const DAILY_LOSS_LIMIT = 3;
// A run that ends in defeat still pays half the bank it built.
export const DEFEAT_PAYOUT_PERCENT = 50;
// Every payout leaves the pool wallet, so one run can never be worth more than
// this in dollars, whatever a record or a price feed says. The ladder tops out
// near nineteen cents, so the ceiling only ever catches corrupt data.
export const MAX_PAYOUT_USD = 0.25;
// A win must at least take a couple of seconds and deal the boss's whole health
// bar in damage; anything faster or lighter is not a real fight.
export const MIN_WIN_SECONDS = 3;

// An amount on Stellar's seven-decimal grid, floored so a purse can never be
// worth more than it was sized for.
export function toStroops(amount: number): number {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n * STROOP_SCALE) / STROOP_SCALE;
}

// A purse in the token being fought: its dollar value at the run's price.
export function quotaTokens(usd: number, priceUsd: number): number {
  if (!(usd > 0) || !(priceUsd > 0)) return 0;
  return toStroops(usd / priceUsd);
}

// The most one run may pay out, in the token being fought.
export function payoutCapTokens(priceUsd: number): number {
  return quotaTokens(MAX_PAYOUT_USD, priceUsd);
}

export function defeatPayout(bank: number, levelsBeaten: number): number {
  if (!levelsBeaten || !bank || bank <= 0) return 0;
  return toStroops(bank * (DEFEAT_PAYOUT_PERCENT / 100));
}

export function bossFor(defeated: number): Boss {
  const index = Math.min(Math.max(Math.floor(defeated || 0), 0), BOSSES.length - 1);
  return BOSSES[index];
}

// What the client is allowed to know about the boss before the fight starts. The
// purse is in tokens, so it stays null until the token's price is known.
export function publicBoss(boss: Boss, prizeTokens?: number | null) {
  return {
    level: boss.level,
    name: boss.name,
    hp: boss.hp,
    damage: boss.damage,
    interval: boss.interval,
    prize_usd: boss.prize_usd,
    prize: prizeTokens == null ? null : toStroops(prizeTokens),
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

const HORIZON = 'https://horizon.stellar.org';
const USDC_ISSUER = 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';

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

// XLM priced in dollars: USDC is a dollar, and the XLM/USDC book quotes one XLM
// in it.
export async function xlmUsdPrice(): Promise<number | null> {
  try {
    const res = await fetch(
      `${HORIZON}/order_book?selling_asset_type=native&buying_asset_type=credit_alphanum4` +
        `&buying_asset_code=USDC&buying_asset_issuer=${USDC_ISSUER}&limit=1`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return null;
    const book = await res.json();
    const bid = parseFloat(book?.bids?.[0]?.price);
    const ask = parseFloat(book?.asks?.[0]?.price);
    const prices = [bid, ask].filter((p) => p > 0);
    if (!prices.length) return null;
    return prices.reduce((sum, p) => sum + p, 0) / prices.length;
  } catch {
    return null;
  }
}

// The token's price in XLM, read from its recent fills the same way the market
// screens read it. Both directions of the pair are read, so a token that has only
// ever sold still has a price.
export async function tokenXlmPrice(code: string, issuer: string): Promise<number | null> {
  const type = code.length <= 4 ? 'credit_alphanum4' : 'credit_alphanum12';
  const side = `asset_type=${type}&asset_code=${encodeURIComponent(code)}&asset_issuer=${encodeURIComponent(issuer)}`;
  const [base, counter] = await Promise.all([
    fetchTrades(`${HORIZON}/trades?base_${side}&counter_asset_type=native&limit=20&order=desc`),
    fetchTrades(`${HORIZON}/trades?counter_${side}&base_asset_type=native&limit=20&order=desc`),
  ]);

  const prices = [...base, ...counter]
    .map((t) => {
      const n = parseFloat(t.price?.n);
      const d = parseFloat(t.price?.d);
      if (!n || !d) return 0;
      const isTokenBase = t.base_asset_code === code && t.base_asset_issuer === issuer;
      return isTokenBase ? n / d : d / n;
    })
    .filter((p) => p > 0);

  if (!prices.length) return null;
  return median(prices);
}

// What one token is worth in dollars: its XLM pair price times XLM's own dollar
// price. A listing's stored XLM price stands in when the pair has not traded yet.
export async function tokenPriceUsd(
  code: string,
  issuer: string,
  storedXlmPrice?: number | null
): Promise<number | null> {
  if (!code || !issuer) return null;
  const [xlmUsd, liveXlm] = await Promise.all([xlmUsdPrice(), tokenXlmPrice(code, issuer)]);
  const stored = Number(storedXlmPrice);
  const tokenXlm = liveXlm && liveXlm > 0 ? liveXlm : stored > 0 ? stored : null;
  if (!tokenXlm || !xlmUsd || !(xlmUsd > 0)) return null;
  return tokenXlm * xlmUsd;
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