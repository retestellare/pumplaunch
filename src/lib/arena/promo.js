// The arena's promo cards: what each one says, the link it posts, and the
// public copy of its picture that the link's preview points at. The artwork
// itself is drawn in promoArt.js.
import { HOME_DOMAIN } from '@/lib/stellar';
import { base44 } from '@/api/base44Client';
import { renderPromoCard } from '@/lib/arena/promoArt';

// Bumped whenever the artwork changes, so an old picture stored for a card is
// replaced by the current design. Must match CARD_VERSION in the arenaShare
// function, which owns the stored copy.
export const ARENA_CARD_VERSION = 1;

export const ARENA_PROMOS = [
  {
    id: 'boss',
    post: 'Fight the boss',
    line: 'Beat the boss in 60 seconds and bank the prize. Lose and you keep half.',
    accent: '#00F59B',
    accent2: '#00B877',
    art: 'boss',
    panel: {
      label: 'BOSS ON DECK',
      chip: '60 SECONDS',
      barLabel: 'BOSS HP',
      bar: 0.72,
      left: 'PRIZE 0.015 XLM',
      right: 'RANKED WEEKLY',
    },
    stats: [
      ['ENTRY', 'FREE'],
      ['LEVELS', '5 / 24H'],
      ['BANK CAP', '1 XLM'],
    ],
  },
  {
    id: 'bank',
    post: 'Take the pool',
    line: 'Every win lands in your run bank. Cash out 100% whenever you want it.',
    accent: '#FF3D8B',
    accent2: '#B3125B',
    art: 'bank',
    panel: {
      label: 'RUN BANK',
      chip: 'CASH OUT 100%',
      barLabel: 'BANK FILLED',
      bar: 0.86,
      left: 'PAYS TO YOUR WALLET',
      right: 'NO LOCK-UP',
    },
    stats: [
      ['PAYOUT', '100%'],
      ['DEFEAT', 'KEEPS 50%'],
      ['NETWORK', 'STELLAR'],
    ],
  },
  {
    id: 'free',
    post: 'Free to play',
    line: 'No entry fee, no gas war. Five levels every 24 hours, then the timer resets.',
    accent: '#FFC53D',
    accent2: '#C2870B',
    art: 'free',
    panel: {
      label: 'DAILY PASS',
      chip: 'RESETS IN 24H',
      barLabel: 'LEVELS LEFT TODAY',
      bar: 1,
      left: 'ENTRY 0 XLM',
      right: '5 LEVELS',
    },
    stats: [
      ['ENTRY', 'FREE'],
      ['FIGHT', '0.001 XLM'],
      ['FEES', 'SUB-CENT'],
    ],
  },
];

// The shared link answers link previews with the card itself (a crawler reads
// the picture from this address) and forwards everyone else to the arena.
export function arenaShareUrl(cardId) {
  // The version rides along, so new artwork gets a fresh address instead of a
  // preview the networks already cached.
  return `https://${HOME_DOMAIN}/functions/arenaShare?card=${encodeURIComponent(cardId)}&v=${ARENA_CARD_VERSION}`;
}

// The post itself: the card's caption, capped at the 20 characters it was
// written to fit, plus the arena's address.
export function arenaPromoShare(promo) {
  return {
    title: `${promo.post} — Meme Arena`,
    text: promo.post.slice(0, 20),
    url: arenaShareUrl(promo.id),
  };
}

// A preview picture has to outlive the browser that drew it: the crawler
// fetches it long after, so the card is uploaded to public storage and recorded
// by the server. The cards carry the app's name, so only its own wallet — proven
// by a signature — may record one.
export async function registerArenaCard(promo, file, auth) {
  if (!file || !auth?.wallet || !auth?.proof) return '';
  try {
    const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
    const res = await base44.functions.invoke('arenaShare', {
      action: 'save',
      card_id: promo.id,
      file_url,
      version: ARENA_CARD_VERSION,
      wallet: auth.wallet,
      proof: auth.proof,
    });
    return res.data?.image_url || '';
  } catch {
    return '';
  }
}

// One card ready to show and to share: the picture for the preview and the
// public address its link points at. A card already drawn for this design is
// kept for the session, so revisiting the arena costs no drawing or upload.
const cardCache = new Map();
const cardInflight = new Map();

export async function loadArenaCard(promo, storedUrl) {
  const key = `${ARENA_CARD_VERSION}:${promo.id}`;
  const cached = cardCache.get(key);
  if (cached) return cached;
  if (cardInflight.has(key)) return cardInflight.get(key);

  const task = (async () => {
    // A card the server already holds needs no drawing: its public address is
    // the preview and the link's own picture.
    if (storedUrl) {
      const card = { preview: storedUrl, image_url: storedUrl, file: null };
      cardCache.set(key, card);
      return card;
    }
    const file = await renderPromoCard(promo).catch(() => null);
    return { preview: file ? URL.createObjectURL(file) : '', image_url: '', file };
  })().finally(() => cardInflight.delete(key));

  cardInflight.set(key, task);
  return task;
}