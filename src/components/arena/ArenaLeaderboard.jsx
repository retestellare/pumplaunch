import { shortAddr } from '@/lib/profiles';

// The week's two boards: the fighters who have beaten the most bosses, and the
// tokens that carried them.
export default function ArenaLeaderboard({ fighters, tokens, walletAddress }) {
  return (
    <div className="rounded-2xl border border-[#1B2620] bg-[#0E1411] p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-black uppercase tracking-[.18em] text-white/50">Weekly arena</h3>
        <span className="text-[9px] font-bold uppercase tracking-[.12em] text-white/25">Resets Monday</span>
      </div>

      <div className="mt-3">
        <div className="text-[9px] font-black uppercase tracking-[.16em] text-white/30 mb-1.5">Top fighters</div>
        {fighters.length === 0 ? (
          <p className="text-[11px] text-white/30">No boss has fallen yet this week.</p>
        ) : (
          <div className="space-y-1">
            {fighters.map((f, i) => {
              const mine = f.wallet_address === walletAddress;
              return (
                <div
                  key={f.id}
                  className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${
                    mine ? 'bg-[#10B981]/[0.1]' : ''
                  }`}
                >
                  <span className="w-4 text-[10px] font-black tabular-nums text-[#10B981]">{i + 1}</span>
                  <span className={`flex-1 text-[11px] font-bold truncate font-mono ${mine ? 'text-[#10B981]' : 'text-white/70'}`}>
                    {mine ? 'You' : shortAddr(f.wallet_address)}
                  </span>
                  <span className="text-[10px] font-black text-white/45 tabular-nums">
                    {f.bosses_defeated} {f.bosses_defeated === 1 ? 'boss' : 'bosses'}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="mt-4">
        <div className="text-[9px] font-black uppercase tracking-[.16em] text-white/30 mb-1.5">Top tokens</div>
        {tokens.length === 0 ? (
          <p className="text-[11px] text-white/30">No token has beaten a boss yet this week.</p>
        ) : (
          <div className="space-y-1">
            {tokens.map((t, i) => (
              <div key={t.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5">
                <span className="w-4 text-[10px] font-black tabular-nums text-[#10B981]">{i + 1}</span>
                <span className="flex-1 text-[11px] font-extrabold truncate">${t.token_code}</span>
                <span className="text-[10px] font-black text-white/45 tabular-nums">
                  {t.bosses_defeated} {t.bosses_defeated === 1 ? 'boss' : 'bosses'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}