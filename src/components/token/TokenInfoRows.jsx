import { CURVE_PRESETS } from '@/lib/stellar';

function fmt(n, d = 2) {
  if (n == null || isNaN(n)) return '—';
  return Number(n).toLocaleString(undefined, { maximumFractionDigits: d });
}

function Row({ label, value, sub, tone }) {
  return (
    <div className="flex items-start justify-between gap-3 text-sm">
      <span className="text-white/40">{label}</span>
      <span className="text-right">
        <span className={`block font-medium ${tone || ''}`}>{value}</span>
        {sub && <span className="block text-[10px] text-white/30 mt-0.5">{sub}</span>}
      </span>
    </div>
  );
}

// How the token itself was launched and how it is supplied — the facts that stay
// the same however the market moves.
export default function TokenInfoRows({ token, market }) {
  const curve = CURVE_PRESETS[token.curve] || CURVE_PRESETS.slow;
  const supply = token.supply || 0;
  const liqPct = token.liquidity_percent != null ? token.liquidity_percent : 100;
  const quotes = market?.quotes?.length ? market.quotes : token.pools?.length ? token.pools : ['xlm'];

  return (
    <div className="bg-[#141518] rounded-2xl p-4 space-y-3">
      <h3 className="font-bold text-sm text-white/80">Token Info</h3>
      <Row
        label="Launch Method"
        value={
          token.launch_model === 'locked'
            ? 'Locked Liquidity'
            : token.is_auto_pool
            ? 'Auto-Pool'
            : 'Bonding Curve'
        }
      />
      <Row label="Markets" value={quotes.map((q) => (q === 'usdc' ? 'USDC' : 'XLM')).join(' + ')} />
      <Row label="Total Supply" value={`${fmt(supply, 0)} ${token.symbol}`} />
      <Row label="Liquidity Allocated" value={`${liqPct}%`} />
      {!token.is_auto_pool && token.launch_model !== 'locked' && (
        <div className="pt-1">
          <div className="text-xs text-white/40 mb-1">Price Curve</div>
          <div className="text-sm font-bold">{curve.label}</div>
          <div className="text-xs text-white/40 mt-0.5">{curve.desc}</div>
        </div>
      )}
    </div>
  );
}