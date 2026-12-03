import { Swords, Shield, Sparkles } from 'lucide-react';

// Three thumb-sized controls, nothing else. Parry is the shield; Super stays
// dark until the meter is full.
export default function ArenaControls({ disabled, special, onAttack, onParry, onSuper }) {
  const charged = special >= 100;
  return (
    <div className="grid grid-cols-3 gap-2 px-3 pt-2 pb-3">
      <button
        onPointerDown={(e) => {
          e.preventDefault();
          onAttack();
        }}
        disabled={disabled}
        className="h-16 rounded-xl bg-[#10B981] text-[#04100b] font-black text-[10px] uppercase tracking-[.06em] flex flex-col items-center justify-center gap-1 shadow-[0_0_18px_rgba(16,185,129,.35)] active:scale-95 transition disabled:opacity-40"
      >
        <Swords size={18} />
        Attack
      </button>

      <button
        onPointerDown={(e) => {
          e.preventDefault();
          onParry();
        }}
        disabled={disabled}
        className="h-16 rounded-xl border border-[#60a5fa]/50 bg-[#0E1411] text-[#60a5fa] font-black text-[10px] uppercase tracking-[.06em] flex flex-col items-center justify-center gap-1 active:scale-95 transition disabled:opacity-40"
      >
        <Shield size={18} />
        Parry
      </button>

      <button
        onPointerDown={(e) => {
          e.preventDefault();
          onSuper();
        }}
        disabled={disabled || !charged}
        className={`h-16 rounded-xl font-black text-[10px] uppercase tracking-[.06em] flex flex-col items-center justify-center gap-1 active:scale-95 transition ${
          charged
            ? 'bg-gradient-to-br from-[#FBBF24] to-[#10B981] text-[#04100b] shadow-[0_0_22px_rgba(251,191,36,.45)]'
            : 'border border-[#1B2620] bg-[#0E1411] text-white/25'
        }`}
      >
        <Sparkles size={18} />
        Super
      </button>
    </div>
  );
}