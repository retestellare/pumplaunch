import { Banknote, BookmarkCheck, Loader2, Play } from 'lucide-react';
import TokenIcon from '@/components/TokenIcon';
import { fmtAmount } from '@/lib/arena/format';

// A run left between two bosses waits here: same level, whole bank, and picking
// it up again costs no daily attempt.
export default function ArenaSavedRun({ saved, token, busy, onResume, onCashOut }) {
  if (!saved) return null;
  const symbol = token?.symbol || saved.token_code;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#10B981]/45 bg-gradient-to-br from-[#0F1A15] to-[#0B0F0D] p-4 animate-[sp-up_.3s_ease-out_both]">
      <div className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-[.2em] text-[#10B981]">
        <BookmarkCheck size={12} /> Resume saved run
      </div>

      <div className="mt-2 flex items-center gap-3">
        <TokenIcon token={token || { symbol }} size={38} shape="square" />
        <div className="min-w-0 flex-1">
          <div className="text-[9px] uppercase tracking-[.14em] text-white/35">Run bank · 100%</div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[24px] font-black leading-none tabular-nums text-[#10B981]">
              {fmtAmount(saved.run_bank)}
            </span>
            <span className="text-[11px] font-black text-[#10B981]/70">${symbol}</span>
          </div>
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between rounded-xl border border-[#1B2620] bg-black/25 px-3 py-2">
        <span className="text-[10px] text-white/40">
          {saved.levels_beaten} beaten · next up
        </span>
        <span className="text-right">
          <span className="block text-[11px] font-black text-white/80">
            {saved.next_boss ? `${saved.next_boss.name} · Lv ${saved.next_boss.level}` : 'Next level'}
          </span>
          {saved.next_boss && (
            <span className="block text-[9px] font-black uppercase tracking-[.12em] text-[#10B981]">
              Difficulty Level {saved.next_boss.difficulty || 1}
            </span>
          )}
        </span>
      </div>

      {saved.at_cap && (
        <p className="mt-2 rounded-lg border border-[#f59e0b]/40 bg-[#f59e0b]/[0.08] px-2.5 py-1.5 text-center text-[9px] font-bold leading-relaxed text-[#f59e0b]">
          Run bank at the 1 XLM cap — cash out, then start a new run.
        </p>
      )}

      {!saved.at_cap && !saved.can_continue && (
        <p className="mt-2 rounded-lg border border-[#f59e0b]/40 bg-[#f59e0b]/[0.08] px-2.5 py-1.5 text-center text-[9px] font-bold leading-relaxed text-[#f59e0b]">
          All 5 levels for today are beaten — cash out now, the game resumes after 24 hours.
        </p>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          onClick={onResume}
          disabled={busy || !saved.can_continue}
          className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#10B981] text-[11px] font-black uppercase tracking-[.06em] text-[#04100b] transition active:scale-[0.99] disabled:opacity-50"
        >
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Play size={14} />} Resume fight
        </button>
        <button
          onClick={onCashOut}
          disabled={busy}
          className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#10B981]/45 bg-[#10B981]/[0.08] text-[11px] font-black uppercase tracking-[.06em] text-[#10B981] transition active:scale-[0.99] disabled:opacity-50"
        >
          <Banknote size={14} /> Cash out 100%
        </button>
      </div>

      <p className="mt-2 text-center text-[9px] text-white/30">
        Saved at level {saved.boss_level} — resuming costs no daily level.
      </p>
    </div>
  );
}