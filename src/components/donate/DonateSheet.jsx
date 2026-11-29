import { useState } from 'react';
import { Heart, Loader2, Share2 } from 'lucide-react';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useWallet } from '@/lib/wallet';
import { useToast } from '@/components/ui/use-toast';
import { refreshApp } from '@/lib/appRefresh';
import { donationShare, sharePayload } from '@/lib/share';
import { DONATION_ADDRESS, DONATION_PRESETS, sendDonation } from '@/lib/donate';
import DonorList from '@/components/donate/DonorList';

export default function DonateSheet({ open, onOpenChange }) {
  const { wallet, connect, connecting } = useWallet();
  const { toast } = useToast();
  const [amount, setAmount] = useState(String(DONATION_PRESETS[0]));
  const [sending, setSending] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState('');
  const [hash, setHash] = useState('');
  const [sentAmount, setSentAmount] = useState(0);

  const value = parseFloat(amount);
  const valid = value > 0;

  const donate = async () => {
    setSending(true);
    setError('');
    try {
      const result = await sendDonation(wallet.address, value);
      setSentAmount(value);
      setHash(result?.hash || 'sent');
      refreshApp();
    } catch (err) {
      setError(err?.message || 'The donation did not go through. Nothing was sent.');
    }
    setSending(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="bg-[#0a0b0d] border-white/5 p-0 max-h-[88vh] overflow-y-auto overscroll-contain"
      >
        <SheetTitle className="sr-only">Donate</SheetTitle>
        <div className="p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-3.5">
          <div className="flex items-center gap-2">
            <Heart size={18} className="text-[#00F59B]" />
            <h2 className="text-[15px] font-bold text-[#F2F7F4]">Support the project</h2>
          </div>

          {hash ? (
            <div className="space-y-2 py-2">
              <p className="text-[13px] text-[#F2F7F4]">Thank you! Your {value} XLM donation was sent.</p>
              {hash !== 'sent' && (
                <a
                  href={`https://stellar.expert/explorer/public/tx/${hash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[12px] text-[#00F59B] underline"
                >
                  View transaction
                </a>
              )}
              <button
                onClick={async () => {
                  setSharing(true);
                  await sharePayload({ ...donationShare({ amount: sentAmount }), toast });
                  setSharing(false);
                }}
                disabled={sharing}
                className="w-full h-11 rounded-xl border border-[#00F59B]/35 bg-[#00F59B]/[.08] text-[11px] font-black uppercase tracking-[.1em] text-[#00F59B] flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Share2 size={14} />
                {sharing ? 'Opening…' : 'Share your donation'}
              </button>
            </div>
          ) : (
            <>
              <p className="text-[12px] text-[#F2F7F4]/55">
                Stellar Pump is built and run independently. A donation in XLM helps keep it online
                and growing.
              </p>
              <div className="flex gap-1.5">
                {DONATION_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    onClick={() => setAmount(String(preset))}
                    className={`flex-1 py-2.5 rounded-[10px] border text-[12px] font-extrabold transition duration-200 ${
                      value === preset
                        ? 'bg-[#00F59B] text-[#04100B] border-[#00F59B]'
                        : 'bg-[#101816] text-[#F2F7F4]/65 border-[#16211E]'
                    }`}
                  >
                    {preset} XLM
                  </button>
                ))}
              </div>
              <div className="space-y-1.5">
                <p className="text-[10px] font-black tracking-[.14em] uppercase text-[#F2F7F4]/35">
                  Or type your own amount
                </p>
              <div className="flex items-center gap-2 bg-black/30 border border-white/5 rounded-xl px-3 focus-within:border-[#00F59B]/40">
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Amount"
                  className="flex-1 min-w-0 bg-transparent py-3 text-[14px] outline-none"
                />
                <span className="text-[12px] font-bold text-[#F2F7F4]/40">XLM</span>
              </div>
              </div>
              <div className="text-[11px] text-[#F2F7F4]/40 space-y-1">
                <p className="font-mono break-all">To: {DONATION_ADDRESS}</p>
                <p>Estimated network fee: 0.00001 XLM. Sent on Stellar mainnet and cannot be reversed.</p>
              </div>
              {error && <p className="text-[12px] text-[#ff4d6d]">{error}</p>}
              {wallet ? (
                <button
                  onClick={donate}
                  disabled={sending || !valid}
                  className="w-full py-3.5 rounded-xl bg-[#00F59B] text-[#04100B] font-bold text-sm disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {sending && <Loader2 size={16} className="animate-spin" />}
                  {sending ? 'Approve in your wallet…' : valid ? `Donate ${value} XLM` : 'Enter an amount'}
                </button>
              ) : (
                <button
                  onClick={connect}
                  disabled={connecting}
                  className="w-full py-3.5 rounded-xl bg-[#00F59B] text-[#04100B] font-bold text-sm disabled:opacity-50"
                >
                  {connecting ? 'Connecting…' : 'Connect wallet to donate'}
                </button>
              )}
            </>
          )}
          <DonorList refreshToken={hash} />
        </div>
      </SheetContent>
    </Sheet>
  );
}