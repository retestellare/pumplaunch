import { useEffect, useState } from 'react';
import { BellRing, Check, Loader2 } from 'lucide-react';
import { useWallet } from '@/lib/wallet';
import { currentSubscription, enablePush, pushPermission, pushSupported } from '@/lib/push';

// Asks once for permission to send launch alerts, then saves the phone so the
// alerts actually land on it.
export default function NotificationPrompt() {
  const { wallet } = useWallet();
  const [state, setState] = useState('checking'); // checking | ask | on | off
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!pushSupported()) {
      setState('off');
      return;
    }
    currentSubscription()
      .then((sub) => {
        if (active) setState(sub ? 'on' : 'ask');
      })
      .catch(() => {
        if (active) setState(pushPermission() === 'denied' ? 'off' : 'ask');
      });
    return () => {
      active = false;
    };
  }, []);

  const allow = async () => {
    setBusy(true);
    setError('');
    try {
      await enablePush(wallet?.address);
      setState('on');
    } catch (err) {
      setError(err?.message || 'Alerts could not be turned on.');
      setState(pushPermission() === 'denied' ? 'off' : 'ask');
    }
    setBusy(false);
  };

  if (state === 'checking' || state === 'off') return null;

  if (state === 'on') {
    return (
      <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#00F59B]/[.07] border border-[#00F59B]/20">
        <Check size={13} className="text-[#00F59B]" />
        <p className="text-[11px] font-bold text-[#F2F7F4]/60">Launch alerts are on for this device.</p>
      </div>
    );
  }

  return (
    <section className="bg-[#141518] rounded-2xl p-3.5 border border-[#00F59B]/15">
      <div className="flex items-start gap-3">
        <BellRing size={18} className="text-[#00F59B] mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-[#F2F7F4]">Get alerts on this phone</p>
          <p className="mt-0.5 text-[11px] text-[#F2F7F4]/55">
            Turn on notifications and we will ping you the moment a new coin launches.
          </p>
        </div>
      </div>
      {error && <p className="mt-2 text-[11px] text-[#ff4d6d]">{error}</p>}
      <button
        onClick={allow}
        disabled={busy}
        className="mt-3 w-full h-10 rounded-xl bg-[#00F59B] text-[#04100B] text-[11px] font-black uppercase tracking-[.1em] flex items-center justify-center gap-2 disabled:opacity-60"
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <BellRing size={14} />}
        {busy ? 'Turning on…' : 'Allow notifications'}
      </button>
    </section>
  );
}