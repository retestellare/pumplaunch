import { Banknote, BookmarkCheck, ChevronRight, Loader2, Trophy, Lock } from 'lucide-react';
import TokenIcon from '@/components/TokenIcon';
import { fmtAmount } from '@/lib/arena/format';

// Between two bosses: the bank is whole and the player chooses whether to take
// it now or risk it on the next level.
export default function ArenaRunPanel({
  run,
  bank,
  levels,
  nextBoss,
  canContinue,
  atCap,
  dailyCap,
  cashing,
  onCashOut,
  onContinue,
  onSave,
}) {
  const symbol = run.token?.symbol || 'tokens';

  return (
    <div className="px-4 pt-5 pb-4">
      <div className="relative overflow-hidden rounded-2xl border border-[#10B981]/35 bg-[#0E1411] p-5 text-center animate-[sp-up_.35s_ease-out_both]">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#10B981]/15 shadow-[0_0_26px_rgba(16,185,129,.35)]">
          <Trophy size={26} className="text-[#10B981]" />
        </div>

        <div className="mt-3 text-[10px] font-black uppercase tracking-[.2em] text-white/40">Run bank · 100%</div>
        <div className="mt-1 flex items-baseline justify-center gap-1.5">
          <span className="text-[34px] font-black leading-none tabular-nums text-[#10B981]">
            {fmtAmount(bank)}
          </span>
          <span className="text-[12px] font-black text-[#10B981]/70">${symbol}</span>
        </div>
        <div className="mt-1.5 flex items-center justify-center gap-1.5 text-[10px] text-white/35">
          <TokenIcon token={run.token} size={16} shape="square" />
          {levels} {levels === 1 ? 'boss' : 'bosses'} beaten this run
        </div>

        <div className="mt-4 flex items-center justify-between rounded-xl border border-[#1B2620] bg-black/25 px-3 py-2 text-left">
          <div className="min-w-0">
            <div className="text-[9px] font-black uppercase tracking-[.16em] text-white/30">Next up</div>
            <div className="truncate text-[12px] font-black">
              {nextBoss ? `${nextBoss.name} · Lv ${nextBoss.level}` : 'Ladder cleared'}
            </div>
            {nextBoss && (
              <div className="mt-0.5 text-[9px] font-black uppercase tracking-[.14em] text-[#10B981]">
                Difficulty Level {nextBoss.difficulty || 1}
              </div>
            )}
          </div>
          <div className="shrink-0 text-right">
            <div className="text-[9px] font-black uppercase tracking-[.16em] text-white/30">Purse</div>
            <div className="text-[12px] font-black tabular-nums text-[#10B981]">
              {nextBoss?.prize > 0 ? `+${fmtAmount(nextBoss.prize)} ${symbol}` : '—'}
            </div>
          </div>
        </div>

        <div className="mt-4 space-y-2">
          <button
            onClick={onCashOut}
            disabled={cashing}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#10B981] text-[12px] font-black uppercase tracking-[.08em] text-[#04100b] transition active:scale-[0.99] disabled:opacity-60"
          >
            {cashing ? <Loader2 size={16} className="animate-spin" /> : <Banknote size={16} />}
            Cash out {fmtAmount(bank)} ${symbol}
          </button>

          <button
            onClick={onContinue}
            disabled={!canContinue || cashing || atCap || dailyCap}
            className={`flex h-12 w-full items-center justify-center gap-2 rounded-xl border text-[11px] font-black uppercase tracking-[.08em] transition active:scale-[0.99] disabled:opacity-50 ${
              atCap || dailyCap
                ? 'border-[#f59e0b]/40 bg-[#f59e0b]/[0.08] text-[#f59e0b]'
                : 'border-[#1B2620] bg-[#0E1411] text-white/75'
            }`}
          >
            {atCap ? (
              <>
                <Lock size={14} /> 1 XLM cap reached
              </>
            ) : dailyCap ? (
              <>
                <Lock size={14} /> 5 levels done today
              </>
            ) : canContinue ? (
              <>
                <ChevronRight size={16} /> Continue · {nextBoss?.name}
              </>
            ) : (
              <>
                <Lock size={14} /> Cash out to keep going
              </>
            )}
          </button>

          <button
            onClick={onSave}
            disabled={cashing}
            className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-[#1B2620] text-[10px] font-black uppercase tracking-[.08em] text-white/45 transition active:scale-[0.99] disabled:opacity-50"
          >
            <BookmarkCheck size={13} /> Save &amp; resume later
          </button>
        </div>

        <p className={`mt-3 text-[10px] leading-relaxed ${atCap || dailyCap ? 'text-[#f59e0b]/80' : 'text-white/30'}`}>
          {atCap
            ? 'Your run bank has hit the 1 XLM cap — cash out to bank it, then start a new run from level 1.'
            : dailyCap
              ? 'All 5 levels for today are beaten — cash out to bank the run. The game resumes after 24 hours.'
              : 'Cash out keeps 100% of the bank. Lose the next fight and you keep 50%. A run bank stops growing at 1 XLM: once it is full, cash out and start again.'}
        </p>
      </div>
    </div>
  );
}