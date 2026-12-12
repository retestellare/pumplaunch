import { useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Image } from '@/components/ui/image';
import { ImagePlus, Loader2 } from 'lucide-react';
import { squareLogoFile } from '@/lib/logoFile';

// Wallets only render a square PNG of 512px or less, so whatever the creator
// picks from their photos is cropped square and re-encoded here before it is
// stored — any format, any size.
export default function LogoPicker({ value, onChange, onError }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setNote('');
    try {
      const ready = await squareLogoFile(file);
      const { file_url } = await base44.integrations.Core.UploadPublicFile({ file: ready });
      onChange(file_url);
      setNote('Saved as a 512×512 PNG — wallet-ready.');
    } catch (err) {
      onError?.(err?.message || 'Could not save that image.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-white/5 bg-black/30 p-3">
      <div className="flex items-center gap-3">
        {value ? (
          <Image
            src={value}
            fittingType="fill"
            alt="Token logo"
            className="w-14 h-14 rounded-xl border border-white/5 shrink-0"
          />
        ) : (
          <div className="w-14 h-14 rounded-xl bg-white/5 flex items-center justify-center shrink-0">
            <ImagePlus size={20} className="text-white/30" />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={busy}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#00ff88]/10 text-[#00ff88] text-xs font-bold disabled:opacity-50"
          >
            {busy ? <Loader2 size={13} className="animate-spin" /> : <ImagePlus size={13} />}
            {busy ? 'Preparing…' : value ? 'Change from photos' : 'Choose from photos'}
          </button>
          <p className="mt-1.5 text-[10px] leading-relaxed text-white/35">
            Any photo, any size — cropped square and saved as a 512×512 PNG that LOBSTR reads.
          </p>
        </div>
      </div>
      {note && <p className="mt-2 text-[10px] text-[#00ff88]">{note}</p>}
      <input ref={input} type="file" accept="image/*" onChange={pick} className="hidden" />
    </div>
  );
}