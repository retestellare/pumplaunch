import { useEffect, useState } from 'react';
import { BellRing, Loader2 } from 'lucide-react';
import { useWallet } from '@/lib/wallet';
import {
  currentSubscription,
  disablePush,
  enablePush,
  pushPermission,
  pushSupported,
} from '@/lib/push';

// Phone alerts live in the settings menu: one switch that asks the browser for
// permission, saves this phone, and turns the alerts back off again.
export default function PushAlertsRow() {
  const { wallet } = useWallet();
  const [state, setState] = useState('checking'); // checking | on | off | blocked | unsupported
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!pushSupported()) {
      setState('unsupported');
      return;
    }
    const fallback = () => (pushPermission() === 'denied' ? 'blocked' : 'off');
    currentSubscription()
      .then((sub) => {
        if (active) setState(sub ? 'on' : fallback());
      })
      .catch(() => {
        if (active) setState(fallback());
      });
    return () => {
      active = false;
    };
  }, []);

  const on = state === 'on';

  const toggle = async () => {
    if (busy || state === 'checking' || state === 'unsupported') return;
    setBusy(true);
    setError('');
    try {
      if (on) {
        await disablePush(wallet?.address);
        setState('off');
      } else {
        await enablePush(wallet?.address);
        setState('on');
      }
    } catch (err) {
      setError(err?.message || 'Alerts could not be changed.');
      setState(pushPermission() === 'denied' ? 'blocked' : 'off');
    }
    setBusy(false);
  };

  const description = {
    checking: 'Checking this device…',
    on: 'On for this device',
    off: 'Tap to get launch alerts',
    blocked: 'Blocked in browser settings',
    unsupported: 'Not available in this browser',
  }[state];

  return (
    <div className="px-3 py-3 rounded-[12px]">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Phone alerts"
        onClick={toggle}
        disabled={busy || state === 'checking' || state === 'unsupported'}
        className="w-full flex items-center gap-3 text-left select-none transition duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00F59B] disabled:opacity-60"
      >
        <span className="w-9 h-9 rounded-[10px] bg-[#16211E] border border-[#00F59B]/20 text-[#00F59B] flex items-center justify-center shrink-0">
          <BellRing size={17} />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-[13px] font-bold text-[#F2F7F4]">Phone alerts</span>
          <span className="block text-[11px] text-[#F2F7F4]/40 truncate">{description}</span>
        </span>
        <span
          className={`shrink-0 w-[46px] h-[26px] rounded-full border flex items-center px-[3px] transition duration-200 ${
            on
              ? 'bg-[#00F59B] border-[#00F59B] justify-end'
              : 'bg-[#16211E] border-[#00F59B]/20 justify-start'
          }`}
        >
          {busy ? (
            <Loader2 size={14} className="animate-spin text-[#00F59B]" />
          ) : (
            <span
              className={`w-[18px] h-[18px] rounded-full transition duration-200 ${
                on ? 'bg-[#04100B]' : 'bg-[#F2F7F4]/70'
              }`}
            />
          )}
        </span>
      </button>
      {error && <p className="mt-2 pl-12 text-[11px] text-[#ff4d6d]">{error}</p>}
    </div>
  );
}