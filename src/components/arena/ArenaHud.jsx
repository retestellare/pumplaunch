import TokenIcon from '@/components/TokenIcon';

// Both health bars, the special meter and the clock, all read straight off the
// fight object the battle loop mutates.
export default function ArenaHud({ fight, token }) {
  const playerPct = Math.max(0, (fight.playerHp / fight.playerMaxHp) * 100);
  const bossPct = Math.max(0, (fight.bossHp / fight.bossMaxHp) * 100);
  const charged = fight.special >= 100;

  return (
    <div className="px-3 py-2.5">
      <div className="flex items-center gap-2">
        <TokenIcon token={token} size={26} shape="square" />

        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-1 text-[9px] font-black uppercase tracking-[.1em] text-white/50">
            <span className="truncate">${token.symbol}</span>
            <span className="tabular-nums">{Math.ceil(fight.playerHp)}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-black/60 border border-white/10 overflow-hidden">
            <div
              className="h-full transition-[width] duration-150 ease-out"
              style={{ width: `${playerPct}%`, background: 'linear-gradient(90deg,#10B981,#34D399)' }}
            />
          </div>
        </div>

        <div className="w-10 text-center shrink-0">
          <div
            className={`text-lg font-black tabular-nums leading-none ${
              fight.timeLeft <= 10 ? 'text-[#ff4d6d]' : 'text-white'
            }`}
          >
            {Math.ceil(fight.timeLeft)}
          </div>
          <div className="text-[8px] uppercase tracking-[.14em] text-white/30 mt-0.5">sec</div>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-1 text-[9px] font-black uppercase tracking-[.1em] text-white/50">
            <span className="tabular-nums">{Math.ceil(fight.bossHp)}</span>
            <span className="truncate text-right">{fight.boss.name}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-black/60 border border-white/10 overflow-hidden">
            <div
              className="h-full ml-auto transition-[width] duration-150 ease-out"
              style={{ width: `${bossPct}%`, background: 'linear-gradient(90deg,#f97316,#ef4444)' }}
            />
          </div>
        </div>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <span className="text-[8px] font-black uppercase tracking-[.14em] text-[#10B981]">Super</span>
        <div className="flex-1 h-1.5 rounded-full bg-black/60 border border-white/10 overflow-hidden">
          <div
            className="h-full transition-[width] duration-150 ease-out"
            style={{
              width: `${fight.special}%`,
              background: charged ? 'linear-gradient(90deg,#FBBF24,#10B981)' : '#10B981',
            }}
          />
        </div>
        <span className="text-[9px] font-black tabular-nums text-white/45">{Math.floor(fight.special)}%</span>
      </div>
    </div>
  );
}