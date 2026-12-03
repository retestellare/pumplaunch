import { base44 } from '@/api/base44Client';
import { fetchAssetStats, loadAccount, parseBalances } from '@/lib/stellar';
import { mapLimit } from '@/lib/concurrency';

// How many rows get a live 24h reading. The list is a roster, not a market
// screen: enough rows to choose from, few enough to stay instant.
const ENRICH_LIMIT = 8;
const ENRICH_CONCURRENCY = 3;

// The arena roster is both sources at once: every token the app lists plus
// everything the wallet actually holds, merged on code + issuer (a Stellar asset
// is defined by both). Held rows sort first, then the day's movers.
export async function loadArenaTokens(walletAddress) {
  const [listed, account] = await Promise.all([
    base44.entities.Token.list('-created_date', 60).catch(() => []),
    walletAddress ? loadAccount(walletAddress).catch(() => null) : Promise.resolve(null),
  ]);

  const merged = new Map();

  for (const t of listed || []) {
    if (!t.asset_code || !t.issuer) continue;
    const key = `${t.asset_code}:${t.issuer}`;
    merged.set(key, {
      key,
      id: t.id,
      symbol: t.symbol || t.asset_code,
      name: t.name || t.asset_code,
      asset_code: t.asset_code,
      issuer: t.issuer,
      image_url: t.image_url || '',
      home_domain: t.home_domain || '',
      balance: 0,
      change_24h: t.change_24h ?? null,
      source: 'listed',
    });
  }

  const held = account ? parseBalances(account).assets : [];
  for (const a of held) {
    const key = `${a.code}:${a.issuer}`;
    const row = merged.get(key);
    if (row) {
      row.balance = a.balance;
      row.source = 'wallet';
    } else {
      merged.set(key, {
        key,
        symbol: a.code,
        name: a.code,
        asset_code: a.code,
        issuer: a.issuer,
        image_url: '',
        home_domain: '',
        balance: a.balance,
        change_24h: null,
        source: 'wallet',
      });
    }
  }

  const rows = [...merged.values()].sort(
    (a, b) => (b.balance > 0) - (a.balance > 0) || Math.abs(b.change_24h || 0) - Math.abs(a.change_24h || 0)
  );

  // A listing's stored change is written once at launch, so the rows that matter
  // are re-read live; the rest keep whatever the listing carries.
  await mapLimit(rows.slice(0, ENRICH_LIMIT), ENRICH_CONCURRENCY, async (row) => {
    try {
      const stats = await fetchAssetStats(row.asset_code, row.issuer, { quotes: ['xlm'], limit: 20 });
      if (stats?.change24h != null) row.change_24h = stats.change24h;
    } catch {
      /* keep the listing's own figure */
    }
  });

  return rows;
}