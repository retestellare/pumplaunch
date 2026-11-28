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
      const unsupported =
        err?.code === -3 || /does not support/i.test(err?.message || '');
      setError(
        unsupported
          ? 'This wallet cannot sign messages. Connect Freighter, xBull, LOBSTR or WalletConnect to open your inbox.'
          : 'Signing was cancelled. Tap again to unlock your inbox.'
      );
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
        Only you and the wallet you are talking to can read these messages. Sign a
        free message with your wallet to open it on this device. No transaction, no fee.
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