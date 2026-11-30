import { Sparkles } from 'lucide-react';
import BadgeChips, { BADGE_ICONS } from './BadgeChips';
import LockedLiquidityCard from './LockedLiquidityCard';
import TimelockStatusCard from './TimelockStatusCard';
import { liquidityProgress, tokenBadges } from '@/lib/tokenBadges';

function fmt(n, d = 0) {
  return Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: d });
}

function Bar({ pct, tone = '#00ff88' }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-white/10">
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{ width: `${Math.max(1.5, Math.min(100, pct))}%`, background: tone }}
      />
    </div>
  );
}

// How far the token is from graduation, measured two ways: the liquidity actually
// pooled on chain and the share of supply its launch committed to liquidity. The
// stage ladder and the badges follow from those figures alone.
export default function LiquidityProgressTab({ token, market, stats, xlmPerUsdc = 0 }) {
  const progress = liquidityProgress({ token, market, xlmPerUsdc });
  const badges = tokenBadges({ token, market, stats, xlmPerUsdc });
  const earned = badges.filter((b) => b.earned);

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-[#141518] p-4">
        <div className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-[#00ff88]" />
          <h3 className="text-sm font-bold text-white/80">Liquidity progress</h3>
          <span className="ml-auto text-sm font-black text-[#00ff88]">{progress.pct.toFixed(0)}%</span>
        </div>

        <div className="mt-3">
          <Bar pct={progress.pct} />
        </div>

        <div className="mt-2 flex items-baseline justify-between text-[11px]">
          <span className="text-white/40">To graduate</span>
          <span className="font-bold text-[#00ff88]">
            {progress.graduated ? 'Target reached' : `${fmt(progress.remaining)} XLM`}
          </span>
        </div>

        <div className="mt-3 space-y-2 border-t border-white/5 pt-3">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-white/40">Pooled liquidity</span>
            <span className="font-bold text-white/85">
              {fmt(progress.depth, 2)} / {fmt(progress.target)} XLM
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-white/40">Liquidity allocated</span>
            <span className="font-bold text-white/85">{progress.allocated}%</span>
          </div>
          <Bar pct={progress.allocated} tone="#3b82f6" />
        </div>

        <div className="mt-3 space-y-1.5 border-t border-white/5 pt-3">
          {progress.stages.map((stage, i) => (
            <div key={stage.key} className="flex items-center gap-2 text-[11px]">
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[8px] font-black ${
                  stage.reached
                    ? 'border-[#00ff88] bg-[#00ff88]/15 text-[#00ff88]'
                    : 'border-white/15 text-white/25'
                }`}
              >
                {i + 1}
              </span>
              <span className={stage.reached ? 'text-white/80' : 'text-white/35'}>{stage.label}</span>
              <span className="ml-auto text-white/25">{stage.at}%</span>
            </div>
          ))}
        </div>

        <p className="mt-3 text-[10px] leading-relaxed text-white/30">
          Stage: <span className="text-white/60">{progress.stage.label}</span>. Graduation needs {fmt(progress.target)}{' '}
          XLM pooled across the token's XLM and USDC pairs.
        </p>
      </div>

      <div className="rounded-2xl bg-[#141518] p-4">
        <div className="flex items-center gap-2">
          <Sparkles size={13} className="text-[#00ff88]" />
          <h3 className="text-sm font-bold text-white/80">Promotional badges</h3>
          <span className="ml-auto text-[11px] text-white/35">
            {earned.length}/{badges.length}
          </span>
        </div>

        {earned.length > 0 && <BadgeChips badges={badges} className="mt-2" />}

        <div className="mt-3 space-y-1.5">
          {badges.map((badge) => {
            const Icon = BADGE_ICONS[badge.icon];
            return (
              <div
                key={badge.key}
                className={`flex items-center gap-2 rounded-xl px-2.5 py-2 ${
                  badge.earned ? 'bg-white/[.05]' : 'bg-white/[.02]'
                }`}
              >
                <Icon
                  size={13}
                  style={badge.earned ? { color: badge.tone } : undefined}
                  className={badge.earned ? '' : 'text-white/20'}
                />
                <span className={`text-[11px] font-bold ${badge.earned ? 'text-white/85' : 'text-white/30'}`}>
                  {badge.label}
                </span>
                <span className="ml-auto text-right text-[10px] text-white/25">
                  {badge.earned ? 'Earned' : badge.hint}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {token.lock_mode === 'timelock' ? (
        <TimelockStatusCard token={token} />
      ) : (
        token.launch_model === 'locked' && <LockedLiquidityCard token={token} market={market} />
      )}
    </div>
  );
}