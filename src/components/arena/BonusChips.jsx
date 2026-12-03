import { Zap, TrendingUp } from 'lucide-react';

// The two ways a fighter hits harder. Both are decided by the arena server and
// handed back with the session, so the battle never invents its own bonus.
export default function BonusChips({ holding, trending }) {
  const items = [
    { on: holding, icon: Zap, label: '+10% Attack', hint: 'Hold 2+ tokens' },
    { on: trending, icon: TrendingUp, label: '+20% Attack', hint: 'Token trending up 24h' },
  ];
  const total = (holding ? 10 : 0) + (trending ? 20 : 0);

  return (
    <div className="rounded-2xl border border-[#1B2620] bg-[#0E1411] p-3.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-black uppercase tracking-[.18em] text-white/45">Attack bonuses</span>
        <span className={`text-[11px] font-black ${total ? 'text-[#10B981]' : 'text-white/30'}`}>
          +{total}% total
        </span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {items.map(({ on, icon: Icon, label, hint }) => (
          <div
            key={label}
            className={`rounded-xl border px-2.5 py-2 transition ${
              on
                ? 'border-[#10B981]/50 bg-[#10B981]/[0.08]'
                : 'border-[#1B2620] bg-black/20 opacity-60'
            }`}
          >
            <div className={`flex items-center gap-1 ${on ? 'text-[#10B981]' : 'text-white/40'}`}>
              <Icon size={12} />
              <span className="text-[11px] font-black">{label}</span>
            </div>
            <div className="text-[9px] text-white/35 mt-0.5 leading-tight">{hint}</div>
          </div>
        ))}
      </div>
    </div>
  );
}