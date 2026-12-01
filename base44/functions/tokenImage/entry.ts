// Asset logos published by issuers (SEP-1 stellar.toml).
//
// A token launched here keeps its logo in the app's own database, but an asset
// created elsewhere — imported, or simply sitting in a wallet — publishes its
// logo only in its issuer's stellar.toml. A browser usually cannot read that
// file (issuers rarely send a cross-origin header), so the lookup happens here
// and the answer is cached, so every screen can draw the image.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

const HORIZON = 'https://horizon.stellar.org';
const MAX_ASSETS = 40;
const FOUND_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MISSING_TTL_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6000;
const MAX_URL_LENGTH = 500;
const CONCURRENCY = 6;

const reply = (body, status = 200) => Response.json(body, { status });

function assetKey(code, issuer) {
  return `${String(code).trim().toUpperCase()}:${String(issuer).trim()}`;
}

function validCode(value) {
  return /^[A-Za-z0-9]{1,12}$/.test(String(value || '').trim());
}

function validIssuer(value) {
  return /^G[A-Z2-7]{55}$/.test(String(value || '').trim());
}

// A toml host must be a public registrable hostname. An IP literal (`169.254.169.254`,
// `10.0.0.5`, or its decimal spelling) and an internal name
// (`metadata.google.internal`) are what a server-side fetch must never be aimed at,
// and the alphabetic final label is what refuses both.
const BLOCKED_TLDS = /\.(local|localhost|internal|intranet|corp|home|lan|private|test|invalid|example|onion)$/i;

function validDomain(value) {
  const domain = String(value || '').trim().toLowerCase().replace(/\.$/, '');
  if (!domain || domain.length > 253) return false;
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain)) {
    return false;
  }
  if (!/^[a-z]{2,}$/.test(domain.split('.').pop())) return false;
  return !BLOCKED_TLDS.test(domain);
}

async function getText(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { accept: 'text/plain' },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function unquote(raw) {
  return String(raw || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
}

// SEP-1 lists one [[CURRENCIES]] block per asset. The older flat form keeps the
// same facts as CURRENCY_CODE / CURRENCY_LOGO, so both are read.
function readToml(toml) {
  const currencies = [];
  let docLogo = '';
  let block = null;

  for (const line of String(toml).split(/\r?\n/)) {
    const text = line.trim();
    if (!text || text.startsWith('#')) continue;
    if (text === '[[CURRENCIES]]') {
      block = { code: '', issuer: '', image: '' };
      currencies.push(block);
      continue;
    }
    if (text.startsWith('[')) {
      block = null;
      continue;
    }
    const eq = text.indexOf('=');
    if (eq < 0) continue;
    const key = text.slice(0, eq).trim().toUpperCase();
    const value = unquote(text.slice(eq + 1).split('#')[0]);

    if (block) {
      if (key === 'CODE' || key === 'CURRENCY_CODE') block.code = value;
      else if (key === 'ISSUER' || key === 'CURRENCY_ISSUER') block.issuer = value;
      else if (key === 'IMAGE' || key === 'CURRENCY_LOGO') block.image = value;
    } else if (key === 'CURRENCY_LOGO') {
      docLogo = value;
    }
  }

  return { currencies, docLogo };
}

function pickImage(parsed, code, issuer) {
  const wanted = code.toUpperCase();
  const matches = parsed.currencies.filter(
    (entry) =>
      String(entry.code || '').toUpperCase() === wanted && (!entry.issuer || entry.issuer === issuer)
  );
  const withImage = matches.find((entry) => entry.image);
  return withImage?.image || parsed.docLogo || '';
}

// Only a real http(s) image address is shown. The app is served over https, so a
// plain-http logo would be blocked by the browser and is upgraded instead.
function normalizeImage(raw, base) {
  const value = String(raw || '').trim();
  if (!value || value.length > MAX_URL_LENGTH) return '';
  if (/^(data|javascript|file):/i.test(value)) return '';
  let url;
  try {
    url = new URL(value, base);
  } catch {
    return '';
  }
  if (!/^https?:$/.test(url.protocol)) return '';
  url.protocol = 'https:';
  return url.toString();
}

async function homeDomainOf(issuer) {
  const body = await getText(`${HORIZON}/accounts/${issuer}`);
  if (!body) return '';
  try {
    const domain = String(JSON.parse(body)?.home_domain || '').trim();
    return validDomain(domain) ? domain : '';
  } catch {
    return '';
  }
}

async function resolveImage(code, issuer) {
  // The issuer's own account is the only authority on where its toml lives. The
  // caller's hint is never fetched: a request-supplied host is an SSRF primitive,
  // so the lookup target always comes from the chain (and passes validDomain).
  const domain = await homeDomainOf(issuer);
  if (!domain) return { image: '', domain: '' };

  const base = `https://${domain}`;
  const toml = await getText(`${base}/.well-known/stellar.toml`);
  if (!toml) return { image: '', domain };

  const image = normalizeImage(pickImage(readToml(toml), code, issuer), `${base}/`);
  return { image, domain };
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return out;
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const requested = Array.isArray(body?.assets) ? body.assets.slice(0, MAX_ASSETS) : [];
    if (!requested.length) return reply({ images: {} });

    const wanted = new Map();
    for (const item of requested) {
      const code = String(item?.code || '').trim().toUpperCase();
      const issuer = String(item?.issuer || '').trim();
      if (!validCode(code) || !validIssuer(issuer)) continue;
      wanted.set(assetKey(code, issuer), { code, issuer });
    }
    if (!wanted.size) return reply({ images: {} });

    const cached = await base44.asServiceRole.entities.AssetImage.filter(
      { asset_key: { $in: [...wanted.keys()] } },
      { limit: MAX_ASSETS }
    );
    const rows = cached?.items || [];
    const existing = new Map(rows.map((row) => [row.asset_key, row]));

    const images = {};
    const now = Date.now();
    for (const row of rows) {
      const age = now - new Date(row.resolved_at || 0).getTime();
      const ttl = row.image_url ? FOUND_TTL_MS : MISSING_TTL_MS;
      if (age <= ttl) images[row.asset_key] = row.image_url || '';
    }

    const todo = [...wanted.entries()].filter(([key]) => !(key in images));
    if (todo.length) {
      const found = await mapLimit(todo, CONCURRENCY, async ([key, entry]) => {
        const resolved = await resolveImage(entry.code, entry.issuer);
        return { key, ...entry, ...resolved };
      });

      const creates = [];
      const updates = [];
      for (const item of found) {
        images[item.key] = item.image || '';
        const record = {
          asset_key: item.key,
          code: item.code,
          issuer: item.issuer,
          home_domain: item.domain || '',
          image_url: item.image || '',
          resolved_at: new Date().toISOString(),
        };
        const row = existing.get(item.key);
        if (row) updates.push({ id: row.id, ...record });
        else creates.push(record);
      }

      // The cache only saves a second lookup: failing to write it must never
      // keep an image the network just handed back off the screen.
      try {
        if (creates.length) await base44.asServiceRole.entities.AssetImage.bulkCreate(creates);
        if (updates.length) await base44.asServiceRole.entities.AssetImage.bulkUpdate(updates);
      } catch {
        /* cache write failed */
      }
    }

    return reply({ images });
  } catch (error) {
    return reply({ error: error.message }, 500);
  }
}