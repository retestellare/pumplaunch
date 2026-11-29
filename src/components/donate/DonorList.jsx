import { useEffect, useState } from 'react';
import { Heart, Loader2 } from 'lucide-react';
import Avatar from '@/components/Avatar';
import { displayName, resolveProfiles } from '@/lib/profiles';
import { fetchDonations } from '@/lib/donate';
import { timeAgo } from '@/lib/timeAgo';

function amountLabel(value) {
  if (!Number.isFinite(value)) return '0';
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

// The donor wall: everyone who sent the project XLM, newest first, in its own
// scroll area so a long list never pushes the sheet past the screen.
export default function DonorList({ refreshToken }) {
  const [donations, setDonations] = useState(null);
  const [profiles, setProfiles] = useState({});

  useEffect(() => {
    let alive = true;
    (async () => {
      // A fresh donation needs a ledger to close before Horizon lists it.
      if (refreshToken) await new Promise((r) => setTimeout(r, 3000));
      const list = await fetchDonations();
      if (!alive) return;
      setDonations(list);
      const map = await resolveProfiles(list.map((d) => d.from));
      if (alive) setProfiles(map);
    })();
    return () => {
      alive = false;
    };
  }, [refreshToken]);

  return (
    <div className="pt-1">
      <div className="flex items-center gap-1.5 mb-2">
        <Heart size={11} className="text-[#00F59B]/70" />
        <p className="text-[10px] font-black uppercase tracking-[.14em] text-[#F2F7F4]/35">
          Thank you, donors
        </p>
        {donations && donations.length > 0 && (
          <span className="text-[10px] text-[#F2F7F4]/25">· {donations.length}</span>
        )}
      </div>

      {!donations ? (
        <div className="flex justify-center py-4">
          <Loader2 size={16} className="animate-spin text-[#00F59B]" />
        </div>
      ) : donations.length === 0 ? (
        <p className="text-[11px] text-[#F2F7F4]/35 py-2">
          No donations yet — yours would be the first.
        </p>
      ) : (
        <div className="max-h-[190px] overflow-y-auto overscroll-contain rounded-xl border border-[#16211E] bg-[#0c1310] divide-y divide-white/5">
          {donations.map((donation) => (
            <div key={donation.id} className="flex items-center gap-2.5 px-3 py-2">
              <Avatar profile={profiles[donation.from]} address={donation.from} size={26} />
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-bold text-[#F2F7F4] truncate">
                  {displayName(profiles[donation.from], donation.from)}
                </p>
                <p className="text-[10px] text-[#F2F7F4]/35">{timeAgo(donation.at)}</p>
              </div>
              <span className="shrink-0 text-[12px] font-extrabold text-[#00F59B]">
                {amountLabel(donation.amount)} XLM
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}