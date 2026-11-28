import { useState } from 'react';
import { Loader2, Lock } from 'lucide-react';
import { signInboxProof } from '@/lib/messageAuth';

// Messages are only readable by the two wallets in the conversation, so the
// browser has to prove it holds this wallet before the inbox opens.
export default function UnlockInbox({ wallet, onUnlocked }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const unlock = async () => {
    setBusy(true);
    setError('');
    try {
      await signInboxProof(wallet);
      onUnlocked?.();
    } catch (err) {
      const reason = String(err?.message || '');
      if (/reject|declin|cancel|denied|abort/i.test(reason)) {
        setError('Signing was cancelled. Tap again to unlock your inbox.');
      } else if (/does not support|not support|unsupported/i.test(reason)) {
        setError('This wallet cannot sign. Reconnect it and try again.');
      } else {
        setError(
          `Could not unlock with this wallet${reason ? ` (${reason.slice(0, 120)})` : ''}. Reconnect it and tap again.`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-10 rounded-2xl border border-white/10 bg-[#101214] p-5 text-center">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#00ff88]/10">
        <Lock size={19} className="text-[#00ff88]" />
      </div>
      <h2 className="mt-3 text-sm font-bold text-white">Your inbox is private</h2>
      <p className="mt-1.5 text-[12px] leading-relaxed text-white/45">
        Only you and the wallet you are talking to can read these messages. Sign once
        with your wallet to open it on this device. Nothing is sent and nothing is charged.
      </p>
      <button
        onClick={unlock}
        disabled={busy}
        className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#00ff88] text-sm font-bold text-black transition duration-200 disabled:opacity-60"
      >
        {busy ? <Loader2 size={16} className="animate-spin" /> : null}
        {busy ? 'Waiting for your wallet…' : 'Unlock inbox'}
      </button>
      {error && <p className="mt-3 text-[11px] leading-relaxed text-[#ff6b81]">{error}</p>}
    </div>
  );
}