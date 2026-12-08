import { Trophy, Skull, Loader2, Gift, RotateCcw, CheckCircle2, Info } from 'lucide-react';
import TokenIcon from '@/components/TokenIcon';
import ShareButton from '@/components/ShareButton';
import { arenaCashoutShare } from '@/lib/share';
import { fmtAmount } from '@/lib/arena/format';

// What the run came to: the fight's score, the bank it built, and the payout the
// server has made claimable — the whole bank on a cash out, half on a defeat.
export default function ArenaResult({ result, claiming, onClaim, onAgain, onRetry }) {
  const cashed = result.kind === 'cashed';
  const won = result.result === 'won';
  const timeUp = !won && result.elapsed >= 59;
  const title = cashed ? 'CASHED OUT' : won ? 'BOSS DEFEATED' : timeUp ? 'TIME UP' : 'YOU GOT REKT';
  const accent = won ? '#10B981' : '#ff4d6d';
  const pending = result.rewardStatus === 'pending_payout';
  const claimable =
    result.rewardStatus === 'eligible' || pending ? result.reward || 0 : 0;
  const showPayout = !result.demo && (cashed || claimable > 0);

  return (
    <div className="px-4 pt-5 pb-4">
      <div
        className="relative overflow-hidden rounded-2xl border bg-[#0E1411] p-5 text-center animate-[sp-up_.35s_ease-out_both]"
        style={{ borderColor: `${accent}55` }}
      >
        <div
          className="mx-auto w-16 h-16 rounded-full flex items-center justify-center"
          style={{ background: `${accent}1a`, boxShadow: `0 0 28px ${accent}44` }}
        >
          {won ? <Trophy size={30} color={accent} /> : <Skull size={30} color={accent} />}
        </div>

        <h2 className="mt-3 text-[22px] font-black leading-none tracking-tight" style={{ color: accent }}>
          {title}
        </h2>

        <div className="mt-3 flex items-center justify-center gap-2 text-[11px] text-white/45">
          <TokenIcon token={result.token} size={22} shape="square" />
          <span className="font-bold">${result.token.symbol}</span>
          <span className="text-white/20">vs</span>
          <span className="font-bold">{result.boss?.name || 'the boss'}</span>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          {[
            { label: 'Damage', value: fmtAmount(result.damage) },
            { label: 'Crits', value: result.crits ?? 0 },
            { label: 'Time', value: `${Math.round(result.elapsed)}s` },
          ].map((s) => (
            <div key={s.label} className="rounded-xl border border-[#1B2620] bg-black/25 py-2">
              <div className="text-[13px] font-black tabular-nums">{s.value}</div>
              <div className="text-[8px] uppercase tracking-[.14em] text-white/30 mt-0.5">{s.label}</div>
            </div>
          ))}
        </div>

        {!cashed && result.runBank != null && (
          <div className="mt-3 flex items-center justify-between rounded-xl border border-[#1B2620] bg-black/20 px-3 py-2">
            <span className="text-[9px] font-black uppercase tracking-[.14em] text-white/35">Run bank</span>
            <span className="text-[11px] font-black tabular-nums text-white/70">
              {fmtAmount(result.runBank)} ${result.token.symbol}
              {result.levels > 0 && <span className="text-[#10B981]"> · {result.levels} beaten</span>}
            </span>
          </div>
        )}

        {result.demo ? (
          <p className="mt-4 text-[11px] text-white/50">Demo battle — nothing is recorded or rewarded.</p>
        ) : result.recording ? (
          <div className="mt-4 flex items-center justify-center gap-2 text-[11px] font-bold text-[#10B981]">
            <Loader2 size={14} className="animate-spin" /> Recording the run…
          </div>
        ) : result.error ? (
          <div className="mt-4 space-y-2">
            <p className="text-[11px] text-[#ff8fa3]">{result.error}</p>
            <button
              onClick={onRetry}
              className="w-full h-10 rounded-lg border border-[#ff8fa3]/40 text-[#ff8fa3] text-[11px] font-black uppercase tracking-[.06em]"
            >
              Record again
            </button>
          </div>
        ) : showPayout ? (
          <div className="mt-4 rounded-xl border border-[#10B981]/30 bg-[#10B981]/[0.07] p-3">
            {result.rewardStatus === 'claimed' ? (
              <div className="space-y-1">
                <div className="flex items-center justify-center gap-2 text-[11px] font-black text-[#10B981]">
                  <CheckCircle2 size={15} /> {fmtAmount(result.reward)} {result.token.symbol} paid
                </div>
                {result.rewardTx && (
                  <a
                    href={`https://stellar.expert/explorer/public/tx/${result.rewardTx}`}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-[9px] uppercase tracking-[.12em] text-[#10B981]/60 underline"
                  >
                    View the payment
                  </a>
                )}
                {cashed && (
                  <div className="pt-1">
                    <ShareButton
                      payload={arenaCashoutShare({
                        token: result.token,
                        amount: result.reward,
                        levels: result.levels,
                      })}
                      label="Share the win"
                      variant="ghost"
                    />
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="mb-2 text-[10px] font-black uppercase tracking-[.12em] text-white/40">
                  {pending
                    ? 'Confirming on Stellar'
                    : cashed
                      ? 'Whole run bank'
                      : `${result.payoutPercent || 50}% of the run bank`}
                </div>
                <button
                  onClick={onClaim}
                  disabled={claiming}
                  className="w-full h-12 rounded-lg bg-[#10B981] text-[#04100b] font-black text-[12px] uppercase tracking-[.08em] flex items-center justify-center gap-2 active:scale-[0.99] transition disabled:opacity-60"
                >
                  {claiming ? <Loader2 size={16} className="animate-spin" /> : <Gift size={16} />}
                  {pending
                    ? 'Finish the payout'
                    : `Claim ${fmtAmount(result.reward)} ${result.token.symbol}`}
                </button>
              </>
            )}
            {result.claimError && <p className="mt-2 text-[11px] text-[#ff8fa3]">{result.claimError}</p>}
          </div>
        ) : (
          <p className="mt-4 text-[11px] text-white/40">
            No boss fell this run, so the bank stayed empty. A greener token — or a full Super meter — turns it
            around.
          </p>
        )}
      </div>

      <button
        onClick={onAgain}
        className="mt-3 w-full h-12 rounded-xl border border-[#1B2620] bg-[#0E1411] text-white/75 font-black text-[11px] uppercase tracking-[.08em] flex items-center justify-center gap-2 active:scale-[0.99] transition"
      >
        <RotateCcw size={15} /> Back to the roster
      </button>

      <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-relaxed text-white/30">
        <Info size={12} className="shrink-0 mt-0.5" />
        Prizes are paid from the arena pool to your wallet, in the token you fought with.
      </p>
    </div>
  );
}