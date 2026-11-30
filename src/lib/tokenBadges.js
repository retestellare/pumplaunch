import { toXlm } from '@/lib/pools';

// A token graduates once its pools hold this much liquidity, counted in XLM so a
// USDC pool compares on the same scale.
export const GRADUATION_XLM = 5000;

// The ladder the progress bar walks up. Each stage is reached at a share of the
// graduation target, so the badge a token shows always follows from real depth.
const STAGES = [
  { key: 'launch', label: 'New launch', at: 0, hint: 'Listed and trading' },
  { key: 'building', label: 'Building liquidity', at: 25, hint: 'A quarter of the way' },
  { key: 'traction', label: 'Gaining traction', at: 50, hint: 'Halfway there' },
  { key: 'final', label: 'Almost graduated', at: 75, hint: 'Three quarters of the way' },
  { key: 'graduated', label: 'Graduated', at: 100, hint: 'Target reached' },
];

// How much XLM sits in the token's XLM and USDC pools. A pool paired with any
// other asset is left out: its reserve is in a different unit and would distort
// the figure.
export function poolDepthXlm(market, xlmPerUsdc = 0) {
  const pools = Object.values(market?.markets || {})
    .map((m) => m?.pool)
    .filter(Boolean);
  return pools.reduce((sum, p) => sum + toXlm(p.quoteReserve, p.quote, xlmPerUsdc), 0);
}

export function liquidityProgress({ token, market, xlmPerUsdc = 0 }) {
  const depth = poolDepthXlm(market, xlmPerUsdc);
  const pct = Math.max(0, Math.min(100, (depth / GRADUATION_XLM) * 100));
  const allocated = token?.liquidity_percent != null ? Number(token.liquidity_percent) : 100;
  const graduated = !!token?.is_graduated || pct >= 100;
  const index = graduated ? STAGES.length - 1 : Math.min(STAGES.length - 2, Math.floor(pct / 25));

  return {
    depth,
    target: GRADUATION_XLM,
    pct,
    allocated,
    graduated,
    stage: STAGES[index],
    stages: STAGES.map((stage) => ({ ...stage, reached: graduated || pct >= stage.at })),
    remaining: Math.max(0, GRADUATION_XLM - depth),
  };
}

// Badges a token earns from what the chain says about it right now — pooled
// depth, holders, volume, lock state and published links. Nothing here is a
// creator's claim, so the same token always shows the same badges.
export function tokenBadges({ token, market, stats, xlmPerUsdc = 0 }) {
  const { depth, pct } = liquidityProgress({ token, market, xlmPerUsdc });
  const holders = Number(stats?.holders ?? token?.holders ?? 0);
  const volume = Number(stats?.volume24h ?? 0);
  const markets = market?.quotes?.length || 0;
  const locked = token?.lock_mode === 'timelock' || token?.launch_model === 'locked';
  const links = !!(token?.website_url && (token?.x_url || token?.telegram_url));

  return [
    {
      key: 'liquid',
      label: 'Liquid',
      icon: 'droplets',
      tone: '#00ff88',
      earned: depth >= 500,
      hint: '500+ XLM pooled',
    },
    {
      key: 'deep',
      label: 'Deep pool',
      icon: 'waves',
      tone: '#3b82f6',
      earned: depth >= 2000,
      hint: '2,000+ XLM pooled',
    },
    {
      key: 'graduated',
      label: 'Graduated',
      icon: 'cap',
      tone: '#00ff88',
      earned: pct >= 100,
      hint: '5,000 XLM pooled',
    },
    {
      key: 'holders',
      label: '100 holders',
      icon: 'users',
      tone: '#a855f7',
      earned: holders >= 100,
      hint: '100+ wallets hold it',
    },
    {
      key: 'hot',
      label: 'Hot 24h',
      icon: 'flame',
      tone: '#f59e0b',
      earned: volume >= 1000,
      hint: '1,000+ XLM traded today',
    },
    {
      key: 'locked',
      label: 'LP locked',
      icon: 'lock',
      tone: '#00ff88',
      earned: locked,
      hint: 'Liquidity locked at launch',
    },
    {
      key: 'links',
      label: 'Linked up',
      icon: 'badge',
      tone: '#3b82f6',
      earned: links,
      hint: 'Website and a social link added',
    },
    {
      key: 'dual',
      label: 'Dual market',
      icon: 'layers',
      tone: '#a855f7',
      earned: markets > 1,
      hint: 'Trades against XLM and USDC',
    },
  ];
}

export function earnedBadgeLabels(badges) {
  return (badges || []).filter((b) => b.earned).map((b) => b.label);
}