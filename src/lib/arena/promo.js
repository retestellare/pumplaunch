// Promo artwork for the Meme Arena itself: three 1200x630 cards that sell the
// game, each with a caption short enough to post as it stands (20 characters).
// Drawn on a canvas like the token previews, but built around the arena: a boss
// panel, a payout note and a free daily pass.
import {
  FONT,
  H,
  INK,
  NEON,
  PAD,
  W,
  blobFromCanvas,
  createCanvas,
  hashString,
  mulberry32,
  roundRect,
  wrapText,
} from '@/lib/canvasKit';
import { HOME_DOMAIN } from '@/lib/stellar';
import { base44 } from '@/api/base44Client';

const MUTED = 'rgba(242,247,244,0.45)';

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

function rgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function drawBackdrop(ctx, promo) {
  const rand = mulberry32(hashString(promo.id));
  ctx.fillStyle = '#0a0b0d';
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.8, H * 0.45, 30, W * 0.8, H * 0.45, 700);
  glow.addColorStop(0, rgba(promo.accent, 0.3));
  glow.addColorStop(0.5, rgba(promo.accent, 0.09));
  glow.addColorStop(1, 'rgba(10,11,13,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(242,247,244,0.045)';
  ctx.lineWidth = 1;
  for (let x = 24; x < W; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, H);
    ctx.stroke();
  }
  for (let y = 24; y < H; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(W, y + 0.5);
    ctx.stroke();
  }

  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(
      W * 0.8 + (rand() - 0.5) * 140,
      H * 0.45 + (rand() - 0.5) * 80,
      200 + i * 92 + rand() * 40,
      0,
      Math.PI * 2
    );
    ctx.strokeStyle = rgba(promo.accent, 0.16 - i * 0.04);
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawHeader(ctx, promo) {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = NEON;
  ctx.font = `800 34px ${FONT}`;
  ctx.fillText('STELLAR PUMP', PAD, 92);
  ctx.fillStyle = 'rgba(242,247,244,0.4)';
  ctx.font = `600 20px ${FONT}`;
  ctx.fillText('LAUNCH & TRADE ON STELLAR', PAD, 124);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(242,247,244,0.45)';
  ctx.font = `500 24px ${FONT}`;
  ctx.fillText(HOME_DOMAIN, W - PAD, 92);

  const label = 'MEME ARENA · RANKED';
  ctx.font = `800 19px ${FONT}`;
  const chipW = ctx.measureText(label).width + 36;
  const chipX = W - PAD - chipW;
  const chipY = 108;
  roundRect(ctx, chipX, chipY, chipW, 38, 19);
  ctx.fillStyle = rgba(promo.accent, 0.14);
  ctx.fill();
  ctx.strokeStyle = rgba(promo.accent, 0.5);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = promo.accent;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, chipX + 18, chipY + 20);
  ctx.textBaseline = 'alphabetic';
}

function drawHeadline(ctx, promo) {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK;
  ctx.font = `800 82px ${FONT}`;
  const lines = wrapText(ctx, promo.post.toUpperCase(), 520, 2);
  lines.forEach((line, i) => ctx.fillText(line, PAD, 252 + i * 88));

  ctx.fillStyle = MUTED;
  ctx.font = `500 26px ${FONT}`;
  const subY = 252 + (lines.length - 1) * 88 + 56;
  wrapText(ctx, promo.line, 520, 3).forEach((line, i) => ctx.fillText(line, PAD, subY + i * 36));
}

function drawBossHead(ctx, cx, cy, size, accent) {
  const r = size * 0.6;
  ctx.save();
  ctx.fillStyle = accent;
  [-1, 1].forEach((dir) => {
    ctx.beginPath();
    ctx.moveTo(cx + dir * r * 0.95, cy - r * 0.92);
    ctx.lineTo(cx + dir * r * 0.26, cy - r * 0.34);
    ctx.lineTo(cx + dir * r * 1.04, cy - r * 0.1);
    ctx.closePath();
    ctx.fill();
  });

  const g = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
  g.addColorStop(0, '#16241D');
  g.addColorStop(1, '#0A0D0C');
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = rgba(accent, 0.55);
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 30;
  [-1, 1].forEach((dir) => {
    ctx.save();
    ctx.translate(cx + dir * r * 0.42, cy - r * 0.06);
    ctx.rotate(dir * 0.32);
    roundRect(ctx, -r * 0.2, -r * 0.1, r * 0.4, r * 0.2, r * 0.08);
    ctx.fill();
    ctx.restore();
  });
  ctx.shadowBlur = 0;

  ctx.strokeStyle = rgba(accent, 0.8);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.34, cy + r * 0.42);
  ctx.quadraticCurveTo(cx, cy + r * 0.68, cx + r * 0.34, cy + r * 0.42);
  ctx.stroke();
  ctx.restore();
}

function drawNote(ctx, cx, cy, size, accent, accent2) {
  const w = size * 0.78;
  const h = w * 0.56;
  const x = cx - w / 2;
  const y = cy - h / 2;
  ctx.save();
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, accent);
  g.addColorStop(1, accent2);
  roundRect(ctx, x, y, w, h, h * 0.14);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,11,13,0.35)';
  ctx.lineWidth = 3;
  ctx.stroke();

  roundRect(ctx, x + 10, y + 10, w - 20, h - 20, h * 0.1);
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, h * 0.27, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10,11,13,0.32)';
  ctx.fill();

  ctx.fillStyle = '#12060C';
  ctx.font = `800 ${Math.round(h * 0.26)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('XLM', cx, cy + 1);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.restore();
}

function drawTicket(ctx, cx, cy, size, accent) {
  const w = size * 0.92;
  const h = w * 0.6;
  const x = cx - w / 2;
  const y = cy - h / 2;
  ctx.save();
  roundRect(ctx, x, y, w, h, h * 0.16);
  ctx.fillStyle = rgba(accent, 0.14);
  ctx.fill();
  ctx.strokeStyle = rgba(accent, 0.8);
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.setLineDash([9, 9]);
  ctx.beginPath();
  ctx.moveTo(x + w * 0.36, y + 8);
  ctx.lineTo(x + w * 0.36, y + h - 8);
  ctx.strokeStyle = rgba(accent, 0.45);
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(h * 0.52)}px ${FONT}`;
  ctx.fillText('0', x + w * 0.18, cy - h * 0.06);
  ctx.font = `800 ${Math.round(h * 0.17)}px ${FONT}`;
  ctx.fillText('XLM', x + w * 0.18, cy + h * 0.28);

  ctx.textAlign = 'left';
  ctx.fillStyle = accent;
  ctx.font = `800 ${Math.round(h * 0.22)}px ${FONT}`;
  ctx.fillText('FREE', x + w * 0.47, cy - h * 0.06);
  ctx.fillStyle = 'rgba(242,247,244,0.55)';
  ctx.font = `700 ${Math.round(h * 0.13)}px ${FONT}`;
  ctx.fillText('DAILY ENTRY', x + w * 0.47, cy + h * 0.24);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.restore();
}

function drawGlyph(ctx, promo, cx, cy, size) {
  if (promo.art === 'boss') drawBossHead(ctx, cx, cy, size, promo.accent);
  else if (promo.art === 'bank') drawNote(ctx, cx, cy, size, promo.accent, promo.accent2);
  else drawTicket(ctx, cx, cy, size, promo.accent);
}

function drawPanel(ctx, promo) {
  const x = 628;
  const y = 150;
  const w = 500;
  const h = 310;
  const px = x + 28;
  const pw = w - 56;

  roundRect(ctx, x, y, w, h, 28);
  ctx.fillStyle = 'rgba(14,20,17,0.92)';
  ctx.fill();
  ctx.strokeStyle = rgba(promo.accent, 0.4);
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(242,247,244,0.45)';
  ctx.font = `800 20px ${FONT}`;
  ctx.fillText(promo.panel.label, px, y + 52);

  ctx.font = `800 17px ${FONT}`;
  const chipW = ctx.measureText(promo.panel.chip).width + 28;
  const chipX = x + w - 28 - chipW;
  roundRect(ctx, chipX, y + 30, chipW, 32, 16);
  ctx.fillStyle = rgba(promo.accent, 0.14);
  ctx.fill();
  ctx.fillStyle = promo.accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(promo.panel.chip, chipX + chipW / 2, y + 47);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  drawGlyph(ctx, promo, x + w / 2, y + 168, 104);

  ctx.fillStyle = 'rgba(242,247,244,0.4)';
  ctx.font = `700 17px ${FONT}`;
  ctx.fillText(promo.panel.barLabel, px, y + 236);

  const barY = y + 248;
  const barH = 16;
  roundRect(ctx, px, barY, pw, barH, barH / 2);
  ctx.fillStyle = 'rgba(242,247,244,0.1)';
  ctx.fill();

  const fillW = Math.max(barH, pw * promo.panel.bar);
  const g = ctx.createLinearGradient(px, barY, px + fillW, barY);
  g.addColorStop(0, promo.accent);
  g.addColorStop(1, promo.accent2);
  roundRect(ctx, px, barY, fillW, barH, barH / 2);
  ctx.fillStyle = g;
  ctx.fill();

  ctx.fillStyle = promo.accent;
  ctx.font = `800 24px ${FONT}`;
  ctx.fillText(promo.panel.left, px, y + 300);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(242,247,244,0.5)';
  ctx.font = `600 20px ${FONT}`;
  ctx.fillText(promo.panel.right, x + w - 28, y + 300);
  ctx.textAlign = 'left';
}

function drawStats(ctx, promo) {
  const y = 496;
  const colW = (W - PAD * 2) / promo.stats.length;
  ctx.textAlign = 'left';
  promo.stats.forEach(([label, value], i) => {
    const x = PAD + i * colW;
    ctx.fillStyle = 'rgba(242,247,244,0.35)';
    ctx.font = `700 19px ${FONT}`;
    ctx.fillText(label, x, y);
    ctx.fillStyle = i === 0 ? promo.accent : INK;
    ctx.font = `800 38px ${FONT}`;
    ctx.fillText(value, x, y + 44);
  });

  ctx.strokeStyle = 'rgba(242,247,244,0.08)';
  ctx.lineWidth = 1;
  for (let i = 1; i < promo.stats.length; i++) {
    const x = PAD + i * colW - 26;
    ctx.beginPath();
    ctx.moveTo(x, y - 12);
    ctx.lineTo(x, y + 50);
    ctx.stroke();
  }
}

function drawBadge(ctx, promo) {
  const label = 'Meme Arena';
  ctx.font = `700 22px ${FONT}`;
  const w = ctx.measureText(label).width + 44;
  const h = 44;
  const y = H - 62;
  roundRect(ctx, PAD, y, w, h, h / 2);
  ctx.fillStyle = 'rgba(22,33,30,0.9)';
  ctx.fill();
  ctx.strokeStyle = rgba(promo.accent, 0.4);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, PAD + 22, y + h / 2 + 1);
  ctx.textBaseline = 'alphabetic';

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(242,247,244,0.35)';
  ctx.font = `400 21px ${FONT}`;
  ctx.fillText('Five levels a day · free entry · Stellar mainnet', W - PAD, y + 28);
  ctx.textAlign = 'left';
}

// The card as a file, ready for the share sheet: the picture and the caption
// travel together.
export async function renderArenaPromoFile(promo) {
  try {
    const canvas = createCanvas();
    const ctx = canvas.getContext('2d');
    drawBackdrop(ctx, promo);
    drawHeader(ctx, promo);
    drawHeadline(ctx, promo);
    drawPanel(ctx, promo);
    drawStats(ctx, promo);
    drawBadge(ctx, promo);
    const blob = await blobFromCanvas(canvas);
    if (!blob) return null;
    return new File([blob], `meme-arena-${promo.id}.png`, { type: 'image/png' });
  } catch {
    return null;
  }
}

// The shared link answers link previews with the card itself (a crawler reads
// the picture from this address) and forwards everyone else to the arena.
export function arenaShareUrl(cardId) {
  return `https://${HOME_DOMAIN}/functions/arenaShare?card=${encodeURIComponent(cardId)}`;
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
// fetches it long after, so the card is uploaded to public storage once and
// remembered by the server.
async function registerArenaCard(promo, file) {
  try {
    const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
    const res = await base44.functions.invoke('arenaShare', {
      action: 'save',
      card_id: promo.id,
      file_url,
      version: ARENA_CARD_VERSION,
    });
    return res.data?.image_url || file_url;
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
    const file = await renderArenaPromoFile(promo).catch(() => null);
    const imageUrl = storedUrl || (file ? await registerArenaCard(promo, file) : '');
    const card = {
      preview: imageUrl || (file ? URL.createObjectURL(file) : ''),
      image_url: imageUrl,
      file,
    };
    // Only a card with a public address can be reused: a local preview URL
    // dies with the page that made it.
    if (imageUrl) cardCache.set(key, card);
    return card;
  })().finally(() => cardInflight.delete(key));

  cardInflight.set(key, task);
  return task;
}