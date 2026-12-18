import { DIFFICULTY_LABEL, fmtAmount } from '@/lib/arena/format';
import { tokensForXlm } from '@/lib/arena/bosses';

// The boss on deck: level, difficulty, HP and what a win is worth — always in
// XLM, with the fighter's own token equivalent beside it.
export default function BossCard({ boss, defeated = 0, token }) {
  const difficulty = DIFFICULTY_LABEL[Math.min(boss.level - 1, DIFFICULTY_LABEL.length - 1)];
  const prizeXlm = boss.prize_xlm ?? 0;
  const equivalent = token?.price > 0 ? tokensForXlm(prizeXlm, token.price) : 0;

  return (
    <div className="rounded-2xl border border-[#1B2620] bg-[#0E1411] p-4">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-black uppercase tracking-[.2em] text-[#ff4d6d]">Current boss</span>
        <span className="text-[10px] font-bold text-white/35">{defeated} beaten this week</span>
      </div>

      <div className="mt-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xl font-black leading-none tracking-tight truncate">{boss.name}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-white/40">
            <span>
              Level {boss.level} · {difficulty}
            </span>
            <span className="rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-[.12em] text-[#10B981]">
              Difficulty Level {boss.difficulty || 1}
            </span>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-[9px] uppercase tracking-[.16em] text-white/35">Purse</div>
          <div className="text-sm font-black text-[#10B981]">{fmtAmount(prizeXlm)} XLM</div>
          {equivalent > 0 && (
            <div className="text-[9px] font-bold tabular-nums text-white/35">
              ≈ {fmtAmount(equivalent)} ${token.symbol}
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 h-2.5 rounded-full bg-black/50 border border-white/10 overflow-hidden">
        <div
          className="h-full w-full"
          style={{ background: `linear-gradient(90deg, ${boss.color || '#ef4444'}, #f97316)` }}
        />
      </div>

      <div className="mt-2.5 flex items-center justify-between">
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <span
              key={n}
              className={`w-4 h-1.5 rounded-full ${
                n <= boss.level ? 'bg-[#ff4d6d]' : 'bg-white/10'
              }`}
            />
          ))}
        </div>
        <span className="text-[10px] font-bold text-white/35 tabular-nums">
          {boss.hp.toLocaleString()} HP
        </span>
      </div>
    </div>
  );
}