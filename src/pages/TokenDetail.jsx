import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import useGoBack from '@/hooks/useGoBack';
import { base44 } from '@/api/base44Client';
import TokenIcon from '@/components/TokenIcon';
import PriceChartCard from '@/components/charts/PriceChartCard';
import TradingPanel from '@/components/TradingPanel';
import OpenOrders from '@/components/OpenOrders';
import { formatOnChainTrades, priceFills } from '@/lib/stellar';
import { fetchTokenMarket, fetchOtherPools, ROUTE_LABEL } from '@/lib/market';
import SeedPoolPanel from '@/components/SeedPoolPanel';
import PoolBadge from '@/components/PoolBadge';
import BadgeChips from '@/components/token/BadgeChips';
import TokenTabs from '@/components/token/TokenTabs';
import AboutTab from '@/components/token/AboutTab';
import PairsTab from '@/components/token/PairsTab';
import HoldersTab from '@/components/token/HoldersTab';
import CalloutsTab from '@/components/token/CalloutsTab';
import LiquidityProgressTab from '@/components/token/LiquidityProgressTab';
import ShareButton from '@/components/ShareButton';
import TokenOgPreview from '@/components/TokenOgPreview';
import { tokenShare } from '@/lib/share';
import { ensureOgCard } from '@/lib/ogImage';
import { formatXlmPrice } from '@/lib/price';
import { tokenBadges, earnedBadgeLabels } from '@/lib/tokenBadges';
import { useWallet } from '@/lib/wallet';
import { getProof } from '@/lib/walletProof';
import { isAdminWallet } from '@/lib/admin';

function fmtXlm(n, d = 2) {
  if (n == null || isNaN(n)) return '—';
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K XLM`;
  return `${Number(n).toLocaleString(undefined, { maximumFractionDigits: d })} XLM`;
}

export default function TokenDetail() {
  const { id } = useParams();
  const goBack = useGoBack();
  const [token, setToken] = useState(null);
  const [stats, setStats] = useState(null);
  const [market, setMarket] = useState(null);
  const [liveTrades, setLiveTrades] = useState([]);
  const [xlmPerUsdc, setXlmPerUsdc] = useState(0);
  const [ordersKey, setOrdersKey] = useState(0);
  const [ogCard, setOgCard] = useState(null);
  const [tab, setTab] = useState('about');
  const { wallet } = useWallet();

  const load = async () => {
    const t = await base44.entities.Token.get(id);
    setToken(t);
    setStats(null);
    setMarket(null);
    setLiveTrades([]);
    setOrdersKey((k) => k + 1);

    // Every token gets its own share preview: generated once, then reused.
    const cardFor = (s, m) =>
      ensureOgCard(t, {
        price: m?.price,
        change24h: s?.change24h,
        marketCap: m?.price ? m.price * (t.supply || 0) : null,
        holders: s?.holders,
      });

    if (!t.issuer || !t.asset_code) {
      cardFor(null, null).then(setOgCard).catch(() => {});
      return;
    }

    // One call resolves every XLM/USDC pool the token has, normalised to XLM;
    // pools paired with any other asset are read alongside it.
    const [{ stats: s, market: m, xlmPerUsdc: rate }, otherPools] = await Promise.all([
      fetchTokenMarket(t),
      fetchOtherPools(t.asset_code, t.issuer),
    ]);
    setStats(s);
    setMarket({ ...m, otherPools });
    setXlmPerUsdc(rate);
    setLiveTrades(formatOnChainTrades(s.trades, t.asset_code, t.issuer, 20, rate));
    cardFor(s, m).then(setOgCard).catch(() => {});
  };

  useEffect(() => {
    load();
  }, [id]);

  if (!token) {
    return (
      <div className="min-h-screen bg-[#0a0b0d] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-white/10 border-t-[#00ff88] rounded-full animate-spin" />
      </div>
    );
  }

  // One resolved price drives the header, market cap, cards and trade estimates.
  const price = market?.price > 0 ? market.price : null;
  const change24h = stats?.change24h != null ? stats.change24h : null;
  const positive = (change24h ?? 0) >= 0;
  const holders = stats ? stats.holders : token.holders ?? null;
  const volume24h = stats ? stats.volume24h : 0;
  const marketCap = price != null ? price * (token.supply || 0) : null;
  // One pass of the fills feeds the candles and the trade list below.
  const fills = priceFills(stats?.trades || [], token.asset_code, token.issuer, xlmPerUsdc);
  // Badges and progress come from pooled liquidity, holders and volume only, so
  // they always match what the chain reports.
  const badges = tokenBadges({ token, market, stats, xlmPerUsdc });
  const canEdit = !!wallet?.address && (wallet.address === token.creator || isAdminWallet(wallet.address));

  return (
    <div className="min-h-screen bg-[#0a0b0d] text-white max-w-lg mx-auto pb-[calc(5rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-30 bg-[#0a0b0d]/95 backdrop-blur border-b border-white/5 pt-[env(safe-area-inset-top)]">
        <div className="flex items-center gap-3 px-4 h-14">
          <button onClick={goBack} aria-label="Back" className="text-white/70">
            <ChevronLeft size={22} />
          </button>
          <div className="flex items-center gap-2">
            <TokenIcon token={token} size={28} />
            <span className="font-bold">${token.symbol}</span>
            <PoolBadge token={token} />
          </div>
          <ShareButton
            variant="icon"
            className="ml-auto"
            payload={tokenShare({ token, price, change24h, badges: earnedBadgeLabels(badges) })}
            imageFile={ogCard?.file}
          />
        </div>
      </header>
      <main className="p-4 space-y-4">
        <div className="bg-[#141518] rounded-2xl p-4">
          <div className="flex items-start justify-between">
            <div className="flex-1 min-w-0">
              <h2 className="text-2xl font-bold">{token.name}</h2>
              <p className="text-sm text-white/40 mt-1">{token.description || 'A new memecoin on Stellar'}</p>
              {token.issuer && (
                <p className="text-[10px] text-white/30 mt-1 font-mono">
                  {token.asset_code || token.symbol} · {token.issuer.slice(0, 8)}…{token.issuer.slice(-4)}
                </p>
              )}
            </div>
            <TokenIcon token={token} size={56} />
          </div>
          <div className="flex items-end gap-2 mt-4">
            <span className="text-3xl font-bold">{formatXlmPrice(price)}</span>
            <span className={`text-sm font-bold pb-1 ${change24h == null ? 'text-white/30' : positive ? 'text-[#00ff88]' : 'text-[#ff3b5c]'}`}>
              {change24h == null ? '—' : `${positive ? '+' : ''}${change24h.toFixed(2)}%`}
            </span>
          </div>
          <p className="text-[11px] text-white/40 mt-1">
            {price != null && market?.buyRoute
              ? `Best buy via ${ROUTE_LABEL[market.buyRoute]} · 24h change vs first fill today`
              : 'No liquidity yet — this token has no pool and no open offers.'}
          </p>
          <div className="mt-3">
            <PriceChartCard fills={fills} height={150} />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {[
            { label: 'Mkt Cap', value: marketCap != null ? fmtXlm(marketCap) : '—' },
            {
              label: 'Holders',
              value: holders != null ? holders : '—',
              // The holder count opens the wallet-by-wallet breakdown.
              onClick: token.asset_code && token.issuer ? () => setTab('holders') : null,
            },
            { label: 'Vol 24h', value: fmtXlm(volume24h) },
          ].map((s) => {
            const Tag = s.onClick ? 'button' : 'div';
            return (
              <Tag
                key={s.label}
                onClick={s.onClick || undefined}
                aria-label={s.onClick ? 'See who holds this token' : undefined}
                className={`bg-[#141518] rounded-xl p-3 text-center ${
                  s.onClick ? 'transition duration-200 active:scale-[.98] hover:bg-[#17181c]' : ''
                }`}
              >
                <div className="flex items-center justify-center gap-0.5 text-xs text-white/40">
                  {s.label}
                  {s.onClick && <ChevronRight size={11} className="text-[#00ff88]" />}
                </div>
                <div className="text-sm font-bold mt-0.5">{s.value}</div>
              </Tag>
            );
          })}
        </div>

        <BadgeChips badges={badges} className="px-1" />

        <TokenTabs value={tab} onChange={setTab} />

        {tab === 'about' && (
          <AboutTab
            token={token}
            market={market}
            canEdit={canEdit}
            onSaved={(links) => setToken((t) => ({ ...t, ...links }))}
          />
        )}
        {tab === 'pairs' && <PairsTab token={token} market={market} />}
        {tab === 'holders' && <HoldersTab token={token} />}
        {tab === 'callouts' && <CalloutsTab token={token} />}
        {tab === 'liquidity' && (
          <LiquidityProgressTab token={token} market={market} stats={stats} xlmPerUsdc={xlmPerUsdc} />
        )}

        {ogCard?.url && (
          <TokenOgPreview
            token={token}
            url={ogCard.url}
            imageFile={ogCard.file}
            price={price}
            change24h={change24h}
            // Only the launching wallet may record the card on the token; the
            // signature is asked for when that wallet shares, not on page load.
            authorize={async () => {
              const address = wallet?.address;
              if (!address || (address !== token.creator && !isAdminWallet(address))) return null;
              return { wallet: address, proof: await getProof(wallet.address, 'token-og') };
            }}
          />
        )}

        {token.is_auto_pool && market && !market.pool && <SeedPoolPanel token={token} onSeeded={load} />}
        <TradingPanel token={token} market={market} xlmPerUsdc={xlmPerUsdc} onTrade={load} />
        <OpenOrders token={token} refreshKey={ordersKey} />

        <div className="bg-[#141518] rounded-2xl p-4">
          <h3 className="font-bold mb-3">Recent Trades</h3>
          {liveTrades.length === 0 ? (
            <p className="text-sm text-white/30">No on-chain trades yet. Be the first!</p>
          ) : (
            <div className="space-y-2">
              {liveTrades.map((t, i) => (
                <div key={i} className="flex items-center justify-between text-sm">
                  <span className={t.type === 'buy' ? 'text-[#00ff88]' : 'text-[#ff3b5c]'}>
                    {t.type === 'buy' ? 'Buy' : 'Sell'}
                  </span>
                  <span className="text-white/60">{t.tokens?.toFixed(1)} ${token.symbol}</span>
                  <span className="text-white/40">{t.amount_xlm?.toFixed(4)} XLM</span>
                  <span className="text-white/30 text-xs">
                    {new Date(t.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}