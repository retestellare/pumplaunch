import { Image } from '@/components/ui/image';
import ShareButton from '@/components/ShareButton';
import { imageFileFromUrl, tokenShare } from '@/lib/share';
import { registerOgCard } from '@/lib/ogImage';

export default function TokenOgPreview({ token, url, imageFile, price, change24h, authorize }) {
  return (
    <div className="bg-[#141518] rounded-2xl p-4 space-y-3">
      <div>
        <h3 className="text-sm font-bold">Social Preview</h3>
        <p className="text-[11px] text-white/40 mt-0.5">
          Generated automatically for ${token.symbol} — it travels with every share.
        </p>
      </div>
      <Image
        src={url}
        fittingType="fill"
        alt={`$${token.symbol} share preview`}
        className="w-full aspect-[1200/630] rounded-xl border border-white/5"
      />
      <ShareButton
        payload={tokenShare({ token, price, change24h })}
        imageFile={imageFile}
        // The card itself is the picture people want to post, so it is fetched
        // on demand when this session only has its address. Recording it on the
        // token is the launcher's signature, asked for only when sharing.
        prepare={async () => {
          if (authorize) {
            const auth = await authorize().catch(() => null);
            if (auth) await registerOgCard(token, url, auth);
          }
          return (
            imageFile ||
            imageFileFromUrl(url, `${(token.symbol || 'token').toLowerCase()}-preview.png`)
          );
        }}
        preferSheet
        label={`Share $${token.symbol}`}
      />
    </div>
  );
}