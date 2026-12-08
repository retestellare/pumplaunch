import { useEffect, useState } from 'react';
import { Megaphone } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Image } from '@/components/ui/image';
import ShareButton from '@/components/ShareButton';
import { useWallet } from '@/lib/wallet';
import { isAdminWallet } from '@/lib/admin';
import { getProof } from '@/lib/walletProof';
import { ARENA_PROMOS, arenaPromoShare, loadArenaCard, registerArenaCard } from '@/lib/arena/promo';

// Promo cards for the arena: each one is a finished picture with a caption
// short enough to post as-is, and a link that shows that same picture as its
// preview on X, Telegram and the rest.
export default function ArenaShareCards() {
  const { wallet } = useWallet();
  const [cards, setCards] = useState({});

  useEffect(() => {
    let alive = true;
    const blobs = [];
    (async () => {
      // Cards already stored by the server are reused; only a missing one is
      // drawn here.
      const stored = await base44.functions
        .invoke('arenaShare', { action: 'status' })
        .then((res) => res.data?.cards || {})
        .catch(() => ({}));

      for (const promo of ARENA_PROMOS) {
        const card = await loadArenaCard(promo, stored[promo.id]);
        if (!alive) return;
        if (card.preview.startsWith('blob:')) blobs.push(card.preview);
        setCards((prev) => ({ ...prev, [promo.id]: card }));
      }
    })();
    return () => {
      alive = false;
      blobs.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  // The card art is the app's own: recording it on the server is the owner's
  // signature, asked for at the moment they share and only once a week.
  const ensureStored = async (promo, card) => {
    if (!card || card.image_url || !card.file || !isAdminWallet(wallet?.address)) return card;
    try {
      const proof = await getProof(wallet.address, 'arena-share');
      const imageUrl = await registerArenaCard(promo, card.file, { wallet: wallet.address, proof });
      if (!imageUrl) return card;
      const stored = { ...card, image_url: imageUrl, preview: imageUrl };
      setCards((prev) => ({ ...prev, [promo.id]: stored }));
      return stored;
    } catch {
      return card;
    }
  };

  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[.18em] text-white/50">
          <Megaphone size={13} className="text-[#10B981]" /> Promote the arena
        </h3>
        <span className="text-[10px] text-white/30">{ARENA_PROMOS.length} cards</span>
      </div>

      <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {ARENA_PROMOS.map((promo) => {
          const card = cards[promo.id];
          return (
            <div
              key={promo.id}
              className="w-[250px] shrink-0 snap-start rounded-2xl border border-[#1B2620] bg-[#0E1411] p-2.5"
            >
              <div className="overflow-hidden rounded-xl border border-white/5 bg-black/40">
                {card?.preview ? (
                  <Image
                    src={card.preview}
                    alt={promo.post}
                    fittingType="fill"
                    className="aspect-[1200/630] w-full"
                  />
                ) : (
                  <div className="aspect-[1200/630] w-full animate-pulse bg-white/5" />
                )}
              </div>

              <div className="mt-2 flex items-baseline justify-between gap-2">
                <p className="truncate text-[12px] font-black text-white/85">{promo.post}</p>
                <span className="shrink-0 text-[9px] font-bold tabular-nums text-white/25">
                  {promo.post.length}/20
                </span>
              </div>

              {card ? (
                <ShareButton
                  payload={arenaPromoShare(promo)}
                  prepare={async () => {
                    const ready = await ensureStored(promo, card);
                    return ready.file || null;
                  }}
                  preferSheet
                  label="Share card"
                  variant="ghost"
                  className="!py-2.5 !text-[11px] uppercase tracking-[.06em]"
                />
              ) : (
                <div className="h-9 animate-pulse rounded-lg bg-white/5" />
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-1.5 text-[10px] text-white/30">
        The card posts as its own link preview and opens the arena.
      </p>
    </section>
  );
}