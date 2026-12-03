import { useState } from 'react';
import TokenIcon from '@/components/TokenIcon';
import { fmtAmount, fmtChange, changeTone } from '@/lib/arena/format';

// The roster can hold every token the app lists; six rows is a picker, the rest
// is a scroll away.
const VISIBLE = 6;

export default function ArenaTokenList({ tokens, selectedKey, onSelect, loading }) {
  const [expanded, setExpanded] = useState(false);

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
        No tokens listed in the app yet. Launch one to enter the arena.
      </div>
    );
  }

  const base = expanded ? tokens : tokens.slice(0, VISIBLE);
  // A pick made deeper in the list stays on screen when the list folds back.
  const chosen = expanded ? null : tokens.find((t) => t.key === selectedKey);
  const visible = chosen && !base.some((t) => t.key === chosen.key) ? [...base, chosen] : base;
  const hidden = tokens.length - visible.length;

  return (
    <div className="space-y-2">
      {visible.map((t) => {
        const active = selectedKey === t.key;
        const held = t.balance > 0;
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
                {held && (
                  <span className="text-[8px] px-1 py-0.5 rounded bg-[#10B981]/15 text-[#10B981] font-black uppercase tracking-[.06em]">
                    Held
                  </span>
                )}
              </div>
              <div className={`text-[10px] truncate mt-0.5 ${held ? 'text-white/65' : 'text-white/40'}`}>
                {held ? `${fmtAmount(t.balance)} ${t.symbol}` : 'Not held'}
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

      {hidden > 0 && (
        <button
          onClick={() => setExpanded(true)}
          className="w-full rounded-xl border border-[#1B2620] bg-[#0B0F0D] py-2 text-[10px] font-black uppercase tracking-[.1em] text-[#10B981] active:scale-[0.99]"
        >
          Show all {tokens.length} fighters
        </button>
      )}
      {expanded && tokens.length > VISIBLE && (
        <button
          onClick={() => setExpanded(false)}
          className="w-full rounded-xl border border-[#1B2620] bg-[#0B0F0D] py-2 text-[10px] font-black uppercase tracking-[.1em] text-white/50 active:scale-[0.99]"
        >
          Show less
        </button>
      )}
    </div>
  );
}