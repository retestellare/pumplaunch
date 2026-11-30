import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Loader2 } from 'lucide-react';
import { fetchTokenHolders, withShares, majorityRank } from '@/lib/holders';
import { resolveProfiles, displayName } from '@/lib/profiles';
import Avatar from '@/components/Avatar';

const PREVIEW = 20;

function fmtAmount(n) {
  if (n >= 1000) return Math.round(n).toLocaleString('en-US');
  return Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function SummaryCell({ label, value }) {
  return (
    <div className="flex-1 rounded-xl bg-white/[.04] px-2 py-2 text-center">
      <div className="text-[9px] font-black uppercase tracking-[.1em] text-white/35">{label}</div>
      <div className="mt-0.5 text-sm font-bold text-white/90">{value}</div>
    </div>
  );
}

// Who holds the token, read straight from the chain: the biggest wallets first,
// with the point where they pass half of the held supply marked.
export default function HoldersTab({ token }) {
  const [rows, setRows] = useState([]);
  const [profiles, setProfiles] = useState({});
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!token?.asset_code || !token?.issuer) {
      setLoading(false);
      return undefined;
    }
    let active = true;
    setLoading(true);
    setFailed(false);
    fetchTokenHolders(token.asset_code, token.issuer)
      .then(async (holders) => {
        if (!active) return;
        const shaped = withShares(holders);
        setRows(shaped.rows);
        setTotal(shaped.total);
        const map = await resolveProfiles(shaped.rows.slice(0, PREVIEW).map((r) => r.address));
        if (active) setProfiles(map);
      })
      .catch(() => active && setFailed(true))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [token?.asset_code, token?.issuer]);

  if (loading) {
    return (
      <div className="flex justify-center rounded-2xl bg-[#141518] py-16">
        <Loader2 size={22} className="animate-spin text-[#00ff88]" />
      </div>
    );
  }

  if (failed) {
    return (
      <div className="rounded-2xl bg-[#141518] p-6 text-center text-sm text-white/40">
        The holder list is unavailable right now.
      </div>
    );
  }

  if (!rows.length) {
    return (
      <div className="rounded-2xl bg-[#141518] p-6 text-center text-sm text-white/40">
        No wallets hold this token yet.
      </div>
    );
  }

  const cutoff = majorityRank(rows);
  const top = rows[0]?.balance || 0;
  const share = (n) => (rows[n - 1] ? rows[n - 1].cumulative.toFixed(1) : '—');

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-[#141518] p-4">
        <div className="flex items-baseline justify-between">
          <h3 className="text-sm font-bold text-white/80">Holders</h3>
          <span className="text-[11px] text-white/35">{rows.length} wallets</span>
        </div>
        <div className="mt-3 flex gap-1.5">
          <SummaryCell label="Top 1" value={`${share(1)}%`} />
          <SummaryCell label="Top 5" value={`${share(5)}%`} />
          <SummaryCell label="Top 10" value={`${share(10)}%`} />
        </div>
      </div>

      <div className="space-y-1.5">
        {rows.slice(0, PREVIEW).map((row) => {
          const profile = profiles[row.address];
          return (
            <div
              key={row.address}
              className={`relative flex items-center gap-2.5 overflow-hidden rounded-xl px-3 py-2.5 ${
                row.rank <= cutoff ? 'bg-[#00ff88]/[.06]' : 'bg-[#141518]'
              }`}
            >
              <span className="w-5 shrink-0 text-xs font-bold text-white/30">{row.rank}</span>
              <Avatar profile={profile} address={row.address} size={30} />
              <div className="min-w-0 flex-1">
                <Link to={`/profile/${row.address}`} className="block truncate text-xs font-bold text-white/85">
                  {displayName(profile, row.address)}
                </Link>
                <div className="text-[10px] text-white/35">
                  {row.share.toFixed(row.share >= 10 ? 1 : 2)}% of held supply
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-sm font-bold text-white/90">{fmtAmount(row.balance)}</div>
                <div className="text-[9px] uppercase tracking-[.08em] text-white/25">
                  {row.rank === 1 ? 'top holder' : 'tokens'}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <Link
        to={`/token/${token.id}/holders`}
        className="flex items-center justify-center gap-1 rounded-xl border border-white/10 py-2.5 text-[11px] font-bold text-white/60 transition hover:border-[#00ff88]/40 hover:text-[#00ff88]"
      >
        See all {rows.length} holders <ChevronRight size={12} />
      </Link>

      <p className="px-1 text-[10px] leading-relaxed text-white/25">
        {fmtAmount(total)} {token.symbol} across {rows.length} wallets. Highlighted wallets together control more
        than half of the held supply.
      </p>
    </div>
  );
}