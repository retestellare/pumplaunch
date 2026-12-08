import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { ADDRESS_RE, proofIsValid } from '../../shared/walletProof.ts';
import { isAppStorageUrl } from '../../shared/storage.ts';

// The arena's link preview. X, Telegram and the rest read a page's meta tags
// without running its JavaScript, so a plain /arena link can only ever show the
// app's own logo. This endpoint answers a crawler with the chosen promo card as
// the preview image, and sends a real visitor straight on to the arena.
const CARDS: Record<string, { title: string; description: string }> = {
  boss: {
    title: 'Fight the boss — Meme Arena',
    description: 'Beat the boss in 60 seconds and bank the prize. Free entry, five levels a day.',
  },
  bank: {
    title: 'Take the pool — Meme Arena',
    description: 'Every win lands in your run bank. Cash out 100% whenever you want it.',
  },
  free: {
    title: 'Free to play — Meme Arena',
    description: 'No entry fee, five levels every 24 hours on Stellar Pump.',
  },
};

const APP_URL = 'https://pumplaunch.app';
const ARENA_URL = `${APP_URL}/arena`;
const FALLBACK_IMAGE =
  'https://media.base44.com/images/public/6aa9bbacb0994d71286ed596/bd00c4614_logo.png';
const CARD_VERSION = 1;
// The cards are the app's own artwork, not a player's: the wallet that runs the
// platform is the only one allowed to record a picture for them.
const ADMIN_WALLET = 'GBFMX2KMTEFL4ORYKSXVLGNLC3F5WTOEGSXBMVX7QANDSDAH35ULOARU';

const rows = (found: any): any[] => (Array.isArray(found) ? found : found?.items || []);

function escapeHtml(value: string): string {
  return String(value).replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

// Link unfurlers announce themselves; a browser does not.
function isCrawler(userAgent: string): boolean {
  if (!userAgent) return true;
  return /bot|crawl|spider|preview|embed|facebook|twitter|telegram|whatsapp|slack|discord|linkedin|pinterest|reddit|skype|mastodon|bsky|cardyb|iframely|nuzzel|outbrain|bitly|google|bing|apple|yandex|duckduck|qwant|vkshare|tumblr|meta-externalagent/i.test(
    userAgent
  );
}

function cardPage(title: string, description: string, image: string): string {
  const t = escapeHtml(title);
  const d = escapeHtml(description);
  const img = escapeHtml(image);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${t}</title>
    <meta name="description" content="${d}" />
    <link rel="canonical" href="${ARENA_URL}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Stellar Pump" />
    <meta property="og:title" content="${t}" />
    <meta property="og:description" content="${d}" />
    <meta property="og:url" content="${ARENA_URL}" />
    <meta property="og:image" content="${img}" />
    <meta property="og:image:secure_url" content="${img}" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${t}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${t}" />
    <meta name="twitter:description" content="${d}" />
    <meta name="twitter:image" content="${img}" />
    <meta name="twitter:image:alt" content="${t}" />
    <meta name="theme-color" content="#0a0b0d" />
    <meta http-equiv="refresh" content="0;url=${ARENA_URL}" />
  </head>
  <body style="margin:0;background:#0a0b0d;color:#f2f7f4;font-family:system-ui,-apple-system,Segoe UI,sans-serif">
    <div style="min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:24px;text-align:center">
      <img src="${img}" alt="${t}" style="max-width:min(560px,100%);border-radius:16px;border:1px solid rgba(0,245,155,.35)" />
      <a href="${ARENA_URL}" style="display:inline-block;padding:14px 26px;border-radius:12px;background:#00f59b;color:#04100b;font-weight:800;text-decoration:none;letter-spacing:.04em">Open the Meme Arena</a>
    </div>
  </body>
</html>`;
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const db = base44.asServiceRole.entities;

    if (req.method === 'POST') {
      const payload = await req.json().catch(() => ({}));
      const action = String(payload?.action || '');

      // Which cards already have a public picture, so a visitor only uploads a
      // card that is missing or drawn by an older design.
      if (action === 'status') {
        const found = rows(await db.ArenaCard.filter({ version: CARD_VERSION }, { limit: 20 }));
        const cards: Record<string, string> = {};
        found.forEach((record: any) => {
          if (record?.card_id && record?.image_url) cards[record.card_id] = record.image_url;
        });
        return Response.json({ cards, version: CARD_VERSION });
      }

      if (action === 'save') {
        const cardId = String(payload?.card_id || '');
        const fileUrl = String(payload?.file_url || '');
        const version = Number(payload?.version);
        if (!CARDS[cardId]) {
          return Response.json({ error: 'Unknown card' }, { status: 400 });
        }
        if (version !== CARD_VERSION) {
          return Response.json({ error: 'This card design is out of date' }, { status: 400 });
        }
        // The preview carries the app's name wherever an arena link is posted,
        // so only the platform's own wallet, proven by signature, may set it.
        const wallet = String(payload?.wallet || '');
        if (
          !ADDRESS_RE.test(wallet) ||
          wallet !== ADMIN_WALLET ||
          !proofIsValid(wallet, payload?.proof, 'arena-share')
        ) {
          return Response.json({ error: 'Only the app owner can change the arena cards' }, { status: 403 });
        }
        // Only a picture this app uploaded can become the arena's preview.
        if (!isAppStorageUrl(fileUrl)) {
          return Response.json({ error: 'file_url must be an uploaded card' }, { status: 400 });
        }

        const existing = rows(
          await db.ArenaCard.filter({ card_id: cardId, version: CARD_VERSION }, { limit: 1 })
        )[0];
        const saved = existing
          ? await db.ArenaCard.update(existing.id, { image_url: fileUrl })
          : await db.ArenaCard.create({ card_id: cardId, image_url: fileUrl, version: CARD_VERSION });
        return Response.json({ card_id: cardId, image_url: saved.image_url, version: CARD_VERSION });
      }

      return Response.json({ error: 'Unknown arena share action' }, { status: 400 });
    }

    // The platform forwards the caller's own agent apart from the request
    // headers it rewrites, so that is the one that names a link unfurler.
    const forwarded = req.headers.get('x-base44-caller-user-agent');
    const own = req.headers.get('user-agent');
    const callerAgent = forwarded || (own === 'Base44-Backend' ? '' : own || '');
    const verifiedBot = req.headers.get('x-render-verified-bot') === 'true';

    // A person followed the link: the arena itself is the destination. A
    // crawler is answered with the card's meta tags instead.
    if (!verifiedBot && callerAgent && !isCrawler(callerAgent)) {
      return new Response(null, { status: 302, headers: { Location: ARENA_URL } });
    }

    const cardId = String(new URL(req.url).searchParams.get('card') || '');
    const card = CARDS[cardId] || CARDS.boss;
    const stored = rows(
      await db.ArenaCard.filter({ card_id: CARDS[cardId] ? cardId : 'boss', version: CARD_VERSION }, { limit: 1 })
    )[0];
    const image = stored?.image_url || FALLBACK_IMAGE;

    return new Response(cardPage(card.title, card.description, image), {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      },
    });
  } catch (error) {
    return Response.json({ error: error?.message || 'Could not build the share page' }, { status: 500 });
  }
}