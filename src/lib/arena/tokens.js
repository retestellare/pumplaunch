import { base44 } from '@/api/base44Client';
import { fetchAssetStats, loadAccount, parseBalances } from '@/lib/stellar';
import { mapLimit } from '@/lib/concurrency';

const ROSTER_LIMIT = 60;
// How many rows get a live 24h reading. The roster is a picker, not a market
// screen: enough rows to choose from, few enough to stay instant.
const ENRICH_LIMIT = 8;
const ENRICH_CONCURRENCY = 3;
const ACCOUNT_TIMEOUT_MS = 8000;

// Quote assets and fiat tokens are never fighters, even when they are listed.
const NOT_FIGHTERS = new Set(['XLM', 'USDC', 'USDT', 'EURC', 'EUR', 'USD', 'ARS', 'BRL', 'LMX', 'DAI']);

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

// The roster is the app's own listings only — an asset that merely sits in the
// wallet is not a fighter. Balances are matched from the wallet account, so a
// held token shows its amount and sorts to the top.
export async function loadArenaTokens(walletAddress) {
  const [listed, account] = await Promise.all([
    base44.entities.Token.list('-created_date', ROSTER_LIMIT).catch(() => []),
    walletAddress
      ? withTimeout(loadAccount(walletAddress), ACCOUNT_TIMEOUT_MS).catch(() => null)
      : Promise.resolve(null),
  ]);

  const balances = new Map();
  for (const a of account ? parseBalances(account).assets : []) {
    balances.set(`${a.code}:${a.issuer}`, a.balance);
  }

  const rows = [];
  const seen = new Set();
  for (const t of listed || []) {
    if (!t.asset_code || !t.issuer) continue;
    if (NOT_FIGHTERS.has(String(t.asset_code).toUpperCase())) continue;
    const key = `${t.asset_code}:${t.issuer}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      key,
      id: t.id,
      symbol: t.symbol || t.asset_code,
      name: t.name || t.asset_code,
      asset_code: t.asset_code,
      issuer: t.issuer,
      image_url: t.image_url || '',
      home_domain: t.home_domain || '',
      balance: balances.get(key) || 0,
      change_24h: t.change_24h ?? null,
    });
  }

  return rows.sort(
    (a, b) =>
      (b.balance > 0) - (a.balance > 0) ||
      b.balance - a.balance ||
      Math.abs(b.change_24h || 0) - Math.abs(a.change_24h || 0)
  );
}

// A listing's stored change is written once at launch, so the top rows are
// re-read live. This runs after the roster is already on screen and reports each
// reading as it arrives.
export async function enrichArenaTokens(rows, onRow) {
  const movers = rows.filter((r) => r.issuer).slice(0, ENRICH_LIMIT);
  await mapLimit(movers, ENRICH_CONCURRENCY, async (row) => {
    try {
      const stats = await fetchAssetStats(row.asset_code, row.issuer, { quotes: ['xlm'], limit: 20 });
      // The price is what the fight's XLM value converts to, so it travels with
      // the 24h reading.
      if (stats) onRow(row.key, { price: stats.lastPrice || 0, change24h: stats.change24h });
    } catch {
      /* keep the listing's own figure */
    }
  });
}