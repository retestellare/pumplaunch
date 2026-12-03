import TokenIcon from '@/components/TokenIcon';
import { fmtAmount, fmtChange, changeTone } from '@/lib/arena/format';

// The player's roster: every token they hold or the app lists, one tap to pick.
export default function ArenaTokenList({ tokens, selectedKey, onSelect, loading }) {
  if (loading) {
    return (
      <div className="flex justify-center py-10">
        <div className="w-6 h-6 border-2 border-white/10 border-t-[#10B981] rounded-full animate-spin" />
      </div>
    );
  }

  if (!tokens.length) {
    return (
      <div className="rounded-xl border border-[#1B2620] bg-[#0E1411] px-4 py-6 text-center text-[11px] text-white/40">
        No tokens yet. Hold a Stellar token or launch one to enter the arena.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {tokens.map((t) => {
        const active = selectedKey === t.key;
        return (
          <button
            key={t.key}
            onClick={() => onSelect(t.key)}
            className={`w-full flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition duration-200 ${
              active
                ? 'border-[#10B981]/70 bg-[#10B981]/[0.08] shadow-[0_0_18px_rgba(16,185,129,.12)]'
                : 'border-[#1B2620] bg-[#0E1411] hover:border-[#10B981]/35'
            }`}
          >
            <TokenIcon token={t} size={38} shape="square" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[13px] font-extrabold truncate">${t.symbol}</span>
                {t.source === 'wallet' && (
                  <span className="text-[8px] px-1 py-0.5 rounded bg-white/10 text-white/55 font-black uppercase tracking-[.06em]">
                    Wallet
                  </span>
                )}
              </div>
              <div className="text-[10px] text-white/40 truncate mt-0.5">
                {t.balance > 0 ? `${fmtAmount(t.balance)} ${t.symbol}` : 'Not held · listed'}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className={`text-[12px] font-black tabular-nums ${changeTone(t.change_24h)}`}>
                {fmtChange(t.change_24h)}
              </div>
              <div className="text-[9px] uppercase tracking-[.1em] text-white/30 mt-0.5">24h</div>
            </div>
          </button>
        );
      })}
    </div>
  );
}