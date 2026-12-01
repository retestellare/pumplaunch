import { useState } from 'react';
import { Image } from '@/components/ui/image';
import { fmtMintPrice, editionLabel, mintProgress } from '@/lib/nft';
import { isOnChain } from '@/lib/nftLaunch';
import MintProgress from './MintProgress';
import NftTradeSheet from './NftTradeSheet';
import { Sparkles } from 'lucide-react';

// A drop is not minted by buyers: the creator's editions already sit on the
// Stellar DEX, so collecting one is a purchase and selling it is a listing.
// The card therefore offers one path — buy or sell with the holders.
export default function NftCard({ collection, state, onMinted }) {
  const [trading, setTrading] = useState(false);
  const { minted, soldOut } = mintProgress(collection);
  const onChain = isOnChain(collection);
  // A drop can be finished, or its sale order closed, while the record still
  // reads "live": the card follows the network so it never invites a purchase
  // that cannot fill.
  const saleClosed = !!state && !state.onSale && !soldOut;

  return (
    <div className="bg-[#101816] rounded-2xl p-3 space-y-3 border border-[#16211E]">
      <div className="flex items-start gap-3">
        {collection.media_url ? (
          <Image
            src={collection.media_url}
            fittingType="fill"
            alt={collection.name}
            className="w-16 h-16 rounded-xl border border-white/5 shrink-0"
          />
        ) : (
          <div className="w-16 h-16 rounded-xl bg-black/30 border border-white/5 flex items-center justify-center shrink-0">
            <Sparkles size={20} className="text-white/30" />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-sm truncate">{collection.name}</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#00ff88]/10 text-[#00ff88] font-bold shrink-0">
              {collection.edition_type === 'limited' ? 'LIMITED' : '1/1'}
            </span>
          </div>
          <div className="text-xs text-white/40 truncate">
            ${collection.symbol} · {editionLabel(collection)}
            {collection.royalty_percent > 0 ? ` · ${collection.royalty_percent}% royalty` : ''}
          </div>
          {collection.description && (
            <p className="text-[11px] text-white/35 mt-1">{collection.description}</p>
          )}
        </div>
      </div>

      <MintProgress collection={{ ...collection, minted_count: minted }} />

      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="text-sm font-bold">{fmtMintPrice(collection)}</span>
          {onChain && <span className="ml-2 text-[10px] text-white/30">on Stellar Mainnet</span>}
        </div>
        <button
          onClick={() => setTrading(true)}
          disabled={!onChain}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition select-none disabled:opacity-50 ${
            onChain ? 'bg-[#00ff88] text-black' : 'bg-white/5 text-white/30'
          }`}
        >
          {onChain ? 'Buy / Sell' : 'Not on-chain'}
        </button>
      </div>

      {onChain && (soldOut || saleClosed) && (
        <p className="text-[10px] text-white/35">
          {soldOut
            ? 'Every edition is with a collector now. Tap Buy / Sell to get one from a holder.'
            : 'The creator has no sale order open right now. Tap Buy / Sell to trade with holders.'}
        </p>
      )}

      <NftTradeSheet
        open={trading}
        collection={collection}
        onClose={() => setTrading(false)}
        onTraded={onMinted}
      />
    </div>
  );
}