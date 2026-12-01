import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { base44 } from '@/api/base44Client';
import { useWallet } from '@/lib/wallet';
import { useToast } from '@/components/ui/use-toast';
import { getProof } from '@/lib/walletProof';

const FIELDS = [
  { key: 'website_url', label: 'Website', placeholder: 'https://yourproject.xyz' },
  { key: 'telegram_url', label: 'Telegram', placeholder: 'https://t.me/yourchannel' },
  { key: 'x_url', label: 'X', placeholder: 'https://x.com/yourhandle' },
];

// The launching wallet publishes the token's website and socials. It signs a
// short message to prove it is held here, and the server stores the links.
export default function EditLinksSheet({ token, open, onOpenChange, onSaved }) {
  const { wallet } = useWallet();
  const { toast } = useToast();
  const [form, setForm] = useState({ website_url: '', telegram_url: '', x_url: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm({
      website_url: token?.website_url || '',
      telegram_url: token?.telegram_url || '',
      x_url: token?.x_url || '',
    });
  }, [open, token]);

  const save = async () => {
    if (!wallet?.address) {
      toast({ title: 'Connect the wallet that launched this token', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const proof = await getProof(wallet.address, 'token-links');
      const { data } = await base44.functions.invoke('tokenLinks', {
        token_id: token.id,
        wallet: wallet.address,
        proof,
        ...form,
      });
      if (data?.error) throw new Error(data.error);
      onSaved?.(data.links);
      toast({ title: 'Links saved' });
      onOpenChange(false);
    } catch (error) {
      toast({
        title: 'Could not save the links',
        description: error?.message || String(error),
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[85vh] gap-0 overflow-y-auto overscroll-contain rounded-t-2xl border-white/10 bg-[#0f1013] p-0 text-white"
      >
        <div className="border-b border-white/5 px-4 pb-3 pt-4">
          <SheetTitle className="text-base font-bold text-white">Token links</SheetTitle>
          <p className="mt-0.5 text-[11px] text-white/40">
            Shown publicly on ${token?.symbol} — website, Telegram and X.
          </p>
        </div>

        <div className="space-y-3 px-4 py-4">
          {FIELDS.map((field) => (
            <label key={field.key} className="block">
              <span className="text-[10px] font-black uppercase tracking-[.1em] text-white/35">{field.label}</span>
              <input
                value={form[field.key]}
                onChange={(e) => setForm((f) => ({ ...f, [field.key]: e.target.value }))}
                placeholder={field.placeholder}
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                className="mt-1 w-full rounded-xl border border-white/10 bg-white/[.04] px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/25 focus:border-[#00ff88]/50"
              />
            </label>
          ))}
          <p className="text-[10px] leading-relaxed text-white/30">
            Leave a field empty to remove that link. Telegram and X links must point to t.me or x.com.
            Saving asks your wallet to sign a free proof: nothing is sent and no fee is charged.
          </p>
        </div>

        <div className="border-t border-white/5 px-4 py-3">
          <button
            onClick={save}
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#00ff88] py-3 text-sm font-black text-[#04100b] transition active:scale-[.99] disabled:opacity-50"
          >
            {saving && <Loader2 size={15} className="animate-spin" />}
            {saving ? 'Saving…' : 'Save links'}
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}