import { useState } from 'react';
import { Heart } from 'lucide-react';
import DonateSheet from '@/components/donate/DonateSheet';

// The home page's ask: a slim line with a small button that opens the donation sheet.
export default function DonateButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="flex items-center justify-between gap-3 rounded-[12px] bg-[#101816] border border-[#16211E] px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <Heart size={14} className="text-[#00F59B] shrink-0" />
          <p className="text-[11px] text-[#F2F7F4]/60 truncate">
            Enjoying Stellar Pump? Support the project.
          </p>
        </div>
        <button
          onClick={() => setOpen(true)}
          className="shrink-0 h-[28px] px-3 rounded-[8px] bg-[#16211E] border border-[#00F59B]/40 text-[#00F59B] text-[10px] font-extrabold tracking-[.06em] uppercase transition duration-200 hover:shadow-[0_0_10px_rgba(0,245,155,.4)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00F59B]"
        >
          Donate
        </button>
      </div>
      <DonateSheet open={open} onOpenChange={setOpen} />
    </>
  );
}