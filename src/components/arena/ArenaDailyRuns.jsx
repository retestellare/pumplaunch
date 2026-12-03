import { useEffect, useRef, useState } from 'react';
import { Clock, Swords } from 'lucide-react';

const secsLeft = (iso) => {
  const at = new Date(iso).getTime();
  return Number.isFinite(at) ? Math.max(0, Math.ceil((at - Date.now()) / 1000)) : 0;
};

const clock = (total) => {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
};

// The wallet's daily level allowance — five levels per rolling 24 hours — and,
// once it is spent, the live countdown to the moment the oldest level ages out
// and the arena opens again.
export default function ArenaDailyRuns({ levelsLeft = 5, limit = 5, resetAt, onExpire }) {
  const [left, setLeft] = useState(() => (resetAt ? secsLeft(resetAt) : 0));
  const fired = useRef(false);
  const expire = useRef(onExpire);
  expire.current = onExpire;

  useEffect(() => {
    fired.current = false;
    if (!resetAt) {
      setLeft(0);
      return;
    }
    setLeft(secsLeft(resetAt));
    const id = setInterval(() => {
      const next = secsLeft(resetAt);
      setLeft(next);
      if (next <= 0 && !fired.current) {
        fired.current = true;
        expire.current?.();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [resetAt]);

  const out = levelsLeft <= 0;

  return (
    <div className="space-y-1.5">
      <div
        className={`flex items-center justify-between rounded-xl border px-3 py-2.5 ${
          out ? 'border-[#ff4d6d]/35 bg-[#ff4d6d]/[0.06]' : 'border-[#1B2620] bg-[#0E1411]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Swords size={15} className={out ? 'text-[#ff4d6d]' : 'text-[#10B981]'} />
          <div>
            <div className={`text-[11px] font-black uppercase tracking-[.1em] ${out ? 'text-[#ff4d6d]' : 'text-white/80'}`}>
              {out ? 'All levels used today' : `${levelsLeft}/${limit} levels left today`}
            </div>
            <div className="mt-0.5 text-[9px] uppercase tracking-[.1em] text-white/30">
              {out ? 'New fights unlock in' : 'Only levels beaten count'}
            </div>
          </div>
        </div>

        {out ? (
          <span className="flex items-center gap-1 tabular-nums text-[13px] font-black text-[#ff4d6d]">
            <Clock size={12} /> {clock(left)}
          </span>
        ) : (
          <span className="flex items-center gap-1">
            {Array.from({ length: limit }).map((_, i) => (
              <span
                key={i}
                className={`h-2 w-2 rounded-full ${i < levelsLeft ? 'bg-[#10B981]' : 'bg-white/15'}`}
              />
            ))}
          </span>
        )}
      </div>

      {/* The end of the daily section: when the next fight becomes available. */}
      <p className={`px-1 text-[9px] leading-relaxed ${out ? 'text-[#ff4d6d]/80' : 'text-white/30'}`}>
        {out
          ? 'Daily limit reached — the game resumes after 24 hours, the moment the timer above reaches zero.'
          : 'Five levels per 24 hours: beat them all and the game resumes after 24 hours. Defeats never count.'}
      </p>
    </div>
  );
}