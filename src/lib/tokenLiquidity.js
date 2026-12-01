import { horizonJsonSafe } from '@/lib/stellar';
import { USDC_CODE, USDC_ISSUER } from '@/lib/pools';

// Every figure on the liquidity ranking is XLM, so each market a token trades in
// is converted through the live rate of the asset on the other side of it.
const AQUA_CODE = 'AQUA';
const AQUA_ISSUER = 'GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA';
// The quotes the app prices against. EURC and yUSDC have no fixed issuer here:
// Horizon names the one the market actually holds.
const NAMED_QUOTES = ['USDC', 'AQUA', 'EURC', 'yUSDC'];

const NATIVE = 'native';
const NEAR_MID = 0.1; // levels beyond ±10% of the mid are stale orders, not depth
const POOL_LIMIT = 200;
const BOOK_LIMIT = 200;
const RATE_TTL = 60 * 1000;

const rateCache = new Map();
const rateInFlight = new Map();
const issuerCache = new Map();

const keyOf = (code, issuer) => `${code}:${issuer}`;
const typeOf = (code) => (code.length <= 4 ? 'credit_alphanum4' : 'credit_alphanum12');

function sideParams(prefix, key) {
  if (key === NATIVE) return `${prefix}_asset_type=native`;
  const [code, issuer] = key.split(':');
  return `${prefix}_asset_type=${typeOf(code)}&${prefix}_asset_code=${code}&${prefix}_asset_issuer=${issuer}`;
}

// price_r keeps the exact rational price; the 7-decimal field rounds tiny prices
// away and would make a real level look like zero.
function priceOf(row) {
  const n = parseFloat(row?.price_r?.n);
  const d = parseFloat(row?.price_r?.d);
  if (n > 0 && d > 0) return n / d;
  return parseFloat(row?.price) || 0;
}

// The issuer whose XLM market is the deepest. A code can be issued by anyone, and
// a copy with no real book would price the whole ranking off a fake rate, so the
// deepest book wins rather than the first record Horizon lists.
async function issuerOf(code) {
  if (code === USDC_CODE) return USDC_ISSUER;
  if (code === AQUA_CODE) return AQUA_ISSUER;
  if (issuerCache.has(code)) return issuerCache.get(code);

  const data = await horizonJsonSafe(
    `/assets?asset_code=${encodeURIComponent(code)}&limit=5`,
    300000
  );
  let best = '';
  let bestDepth = 0;
  for (const issuer of (data?._embedded?.records || []).map((r) => r.asset_issuer)) {
    if (!issuer) continue;
    const book = await horizonJsonSafe(
      `/order_book?${sideParams('selling', keyOf(code, issuer))}&buying_asset_type=native&limit=5`
    );
    const bids = (book?.bids || []).reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
    const asks = (book?.asks || []).reduce((s, r) => s + (parseFloat(r.amount) || 0) * priceOf(r), 0);
    if (bids + asks > bestDepth) {
      bestDepth = bids + asks;
      best = issuer;
    }
  }
  if (best) issuerCache.set(code, best);
  return best;
}

// XLM per unit of an asset: the mid of its own XLM order book, or its deepest
// XLM pool when the book is empty.
async function computeRate(key) {
  if (key === NATIVE) return 1;
  const hit = rateCache.get(key);
  if (hit && Date.now() - hit.time < RATE_TTL) return hit.rate;

  let rate = 0;
  const book = await horizonJsonSafe(
    `/order_book?${sideParams('selling', key)}&buying_asset_type=native&limit=5`
  );
  const bid = priceOf(book?.bids?.[0]);
  const ask = priceOf(book?.asks?.[0]);
  if (bid > 0 && ask > 0) rate = (bid + ask) / 2;
  else rate = bid || ask;

  if (!rate) {
    const pools = await horizonJsonSafe(`/liquidity_pools?reserves=${key}&reserves=${NATIVE}&limit=20`);
    for (const pool of pools?._embedded?.records || []) {
      const reserves = pool.reserves || [];
      const xlm = parseFloat(reserves.find((r) => r.asset === NATIVE)?.amount) || 0;
      const other = parseFloat(reserves.find((r) => r.asset === key)?.amount) || 0;
      if (xlm > 0 && other > 0) rate = Math.max(rate, xlm / other);
    }
  }
  if (rate > 0) rateCache.set(key, { time: Date.now(), rate });
  return rate;
}

export function rateToXlm(key) {
  if (!key || key === NATIVE) return Promise.resolve(1);
  const hit = rateCache.get(key);
  if (hit && Date.now() - hit.time < RATE_TTL) return Promise.resolve(hit.rate);
  if (rateInFlight.has(key)) return rateInFlight.get(key);
  const pending = computeRate(key).finally(() => rateInFlight.delete(key));
  rateInFlight.set(key, pending);
  return pending;
}

// Resolves the major quotes once, so a hundred tokens convert on one scale
// instead of each discovering its own rate.
export async function fetchXlmRates() {
  const rates = { XLM: 1 };
  const keys = {};
  for (const code of NAMED_QUOTES) {
    const issuer = await issuerOf(code);
    if (issuer) keys[code] = keyOf(code, issuer);
  }
  await Promise.all(
    Object.entries(keys).map(async ([code, key]) => {
      rates[code] = await rateToXlm(key);
    })
  );
  return rates;
}

function bookFor(token, quoteKey) {
  return horizonJsonSafe(
    `/order_book?${sideParams('selling', keyOf(token.asset_code, token.issuer))}&${sideParams(
      'buying',
      quoteKey
    )}&limit=${BOOK_LIMIT}`
  );
}

// One side of a book in XLM. Asks are sized in tokens and bids in the quote
// asset, so an ask is worth its size times its price and a bid already is.
function sideXlm(book, rate, side, nearMid) {
  if (!book) return 0;
  const rows = (side === 'ask' ? book.asks : book.bids) || [];
  const bestBid = priceOf(book.bids?.[0]);
  const bestAsk = priceOf(book.asks?.[0]);
  const mid = bestBid > 0 && bestAsk > 0 ? (bestBid + bestAsk) / 2 : bestBid || bestAsk;
  if (!(mid > 0)) return 0;
  const low = mid * (1 - NEAR_MID);
  const high = mid * (1 + NEAR_MID);

  let total = 0;
  for (const row of rows) {
    const price = priceOf(row);
    if (!(price > 0)) continue;
    if (nearMid && (price < low || price > high)) continue;
    const amount = parseFloat(row.amount) || 0;
    const quoteValue = side === 'ask' ? amount * price : amount;
    total += quoteValue * rate;
  }
  return total;
}

// Every pool the token sits in, whatever it is paired with. Both sides of a
// constant-product pool carry the same value, so the pool is worth twice the side
// that is not this token — which also means a TOKEN/AQUA pool counts in full.
async function poolsFor(token) {
  const tokenKey = keyOf(token.asset_code, token.issuer);
  const data = await horizonJsonSafe(`/liquidity_pools?reserves=${tokenKey}&limit=${POOL_LIMIT}`);
  const records = data?._embedded?.records || [];

  let totalXlm = 0;
  let counted = 0;
  const quotes = new Set();
  for (const pool of records) {
    const other = (pool.reserves || []).find((r) => r.asset !== tokenKey);
    if (!other) continue;
    const amount = parseFloat(other.amount) || 0;
    if (!(amount > 0)) continue;
    const rate = await rateToXlm(other.asset);
    if (!(rate > 0)) continue;
    totalXlm += 2 * amount * rate;
    quotes.add(other.asset);
    counted += 1;
  }
  return { totalXlm, quotes: [...quotes], count: counted };
}

/**
 * What a token is worth in liquidity right now, in XLM:
 * - poolXlm      both sides of every pool it sits in
 * - orderbookXlm live SDEX levels within ±10% of the mid
 * - curveXlm     the XLM still standing in the launch ladder (a token with no
 *                pool yet has no AMM to count, and its curve is the ladder)
 * - lockedXlm    the locked share of the pool, shown but never added again
 * - totalXlm     the ranking figure
 */
export async function computeTokenLiquidity(token) {
  if (!token?.asset_code || !token?.issuer) return null;

  const pools = await poolsFor(token);
  // A pool existing is what graduating means, so the record never has to say so.
  const graduated =
    !!token.is_graduated || !!token.is_auto_pool || token.launch_model === 'locked' || pools.totalXlm > 0;

  // Read XLM and USDC always, plus whatever else the token is really paired with.
  const quoteKeys = [NATIVE, keyOf(USDC_CODE, USDC_ISSUER), ...pools.quotes];
  const books = await Promise.all(
    [...new Set(quoteKeys)].map(async (key) => {
      const rate = await rateToXlm(key);
      if (!(rate > 0)) return null;
      return { rate, book: await bookFor(token, key) };
    })
  );

  let orderbookXlm = 0;
  let curveXlm = 0;
  for (const entry of books) {
    if (!entry) continue;
    orderbookXlm += sideXlm(entry.book, entry.rate, 'bid', true);
    const asks = sideXlm(entry.book, entry.rate, 'ask', graduated);
    // Before graduation the asks are the curve itself, so the whole ladder
    // counts; once pooled, only the live top of the book does.
    if (graduated) orderbookXlm += asks;
    else curveXlm += asks;
  }

  const poolXlm = graduated ? pools.totalXlm : 0;
  const lockedPercent =
    token.launch_model === 'locked' ? 100 : Math.max(0, Number(token.timelock_percent) || 0);
  // The lock sits inside the pool, so it is reported, never added on top.
  const lockedXlm = poolXlm > 0 ? (poolXlm * lockedPercent) / 100 : 0;

  return {
    poolXlm,
    orderbookXlm,
    curveXlm,
    lockedXlm,
    totalXlm: poolXlm + orderbookXlm + curveXlm,
    status: graduated ? 'auto_pool' : 'curve',
    curvePercent: Number(token.liquidity_percent ?? 100),
    lockedPercent,
    pools: pools.count,
  };
}

// 42,500 XLM for a deep pool, 2 decimals for a thin one.
export function formatXlmDepth(value) {
  const n = Number(value) || 0;
  if (n >= 1000) return Math.round(n).toLocaleString('en-US');
  if (n >= 1) return n.toFixed(1);
  return n.toFixed(2);
}