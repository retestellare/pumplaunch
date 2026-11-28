import { Send } from 'lucide-react';
import { Image } from '@/components/ui/image';

const TELEGRAM_URL = 'https://t.me/+qUq44ZR1CtpkNWU0';
const QR_SRC =
  'https://base44.app/api/apps/6aa9bbacb0994d71286ed596/files/mp/public/6aa9bbacb0994d71286ed596/c6353cfb4f2df42d04c22c84a8e7c267_telegram-qr.png';

// The community lives on Telegram: the QR is the fastest way in on a phone.
export default function TelegramCard() {
  return (
    <section className="bg-[#141518] rounded-2xl p-4 border border-[#00F59B]/15">
      <div className="flex items-center gap-2">
        <Send size={16} className="text-[#2AABEE]" />
        <h2 className="text-[13px] font-black tracking-[.1em] uppercase text-[#F2F7F4]">
          Join the community
        </h2>
      </div>
      <p className="mt-1 text-[12px] text-[#F2F7F4]/55">
        Launch alerts, trading talk and support happen in our Telegram channel.
      </p>
      <div className="mt-3 flex items-center gap-3.5">
        <div className="shrink-0 p-1.5 rounded-xl bg-white">
          <Image src={QR_SRC} alt="Telegram channel QR code" className="w-[92px] h-[92px]" fittingType="fit" />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-[11px] text-[#F2F7F4]/40">Scan with your phone camera to join.</p>
          <a
            href={TELEGRAM_URL}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-center gap-2 h-11 rounded-xl bg-[#2AABEE] text-white text-[11px] font-black uppercase tracking-[.1em] transition duration-200 hover:shadow-[0_0_14px_rgba(42,171,238,.55)] active:opacity-85"
          >
            <Send size={14} />
            Open Telegram
          </a>
        </div>
      </div>
    </section>
  );
}