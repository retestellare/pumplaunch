// Asset logos from issuers' stellar.toml files.
//
// A token launched here carries its logo in the app's own database. An asset
// created elsewhere publishes its logo only in its issuer's stellar.toml, which
// a browser usually cannot read (issuers rarely allow cross-origin reads), so
// the lookup runs in the backend and the answer is cached here: a logo is
// fetched once per device, then shown instantly on every screen.
import { base44 } from '@/api/base44Client';

const STORE_KEY = 'sp_toml_logos_v1';
const FOUND_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MISSING_TTL_MS = 6 * 60 * 60 * 1000;
const BATCH_DELAY_MS = 50;

const memory = new Map();
const waiting = new Map();
let hydrated = false;
let timer = null;

function hydrate() {
  if (hydrated) return;
  hydrated = true;
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORE_KEY) || '{}');
    for (const [key, value] of Object.entries(raw || {})) {
      if (value && typeof value.url === 'string') memory.set(key, value);
    }
  } catch {
    /* no cache available */
  }
}

function persist() {
  try {
    const out = {};
    for (const [key, value] of memory) out[key] = value;
    window.localStorage.setItem(STORE_KEY, JSON.stringify(out));
  } catch {
    /* storage full or blocked */
  }
}

export function logoKey(code, issuer) {
  const asset = String(code || '').trim().toUpperCase();
  const account = String(issuer || '').trim();
  return asset && account ? `${asset}:${account}` : '';
}

function fresh(entry) {
  if (!entry) return false;
  const ttl = entry.url ? FOUND_TTL_MS : MISSING_TTL_MS;
  return Date.now() - entry.at <= ttl;
}

// What is already known about this asset: a logo, or '' when the issuer
// publishes none. Both are answers, so neither is asked for again.
export function cachedLogo(code, issuer) {
  hydrate();
  const key = logoKey(code, issuer);
  if (!key) return '';
  const entry = memory.get(key);
  if (!entry) return '';
  if (!fresh(entry)) {
    memory.delete(key);
    return '';
  }
  return entry.url || '';
}

// Every icon that asks in the same moment goes out as one call, so a list of
// twenty assets costs the backend one lookup instead of twenty.
export function requestLogo(code, issuer, homeDomain) {
  const key = logoKey(code, issuer);
  if (!key) return Promise.resolve('');

  hydrate();
  const entry = memory.get(key);
  if (fresh(entry)) return Promise.resolve(entry.url || '');

  return new Promise((resolve) => {
    const pending = waiting.get(key) || {
      code: String(code).trim().toUpperCase(),
      issuer: String(issuer).trim(),
      homeDomain: homeDomain || '',
      resolvers: [],
    };
    pending.resolvers.push(resolve);
    waiting.set(key, pending);
    if (!timer) timer = setTimeout(flush, BATCH_DELAY_MS);
  });
}

async function flush() {
  timer = null;
  const batch = [...waiting.entries()];
  waiting.clear();
  if (!batch.length) return;

  let images = {};
  try {
    const res = await base44.functions.invoke('tokenImage', {
      assets: batch.map(([, entry]) => ({
        code: entry.code,
        issuer: entry.issuer,
        home_domain: entry.homeDomain,
      })),
    });
    const payload = res?.data ?? res;
    images = payload?.images || {};
  } catch {
    // A failed lookup is not remembered: the icon keeps its letter and the next
    // screen asks again.
    for (const [, entry] of batch) entry.resolvers.forEach((resolve) => resolve(''));
    return;
  }

  for (const [key, entry] of batch) {
    const url = images[key] || '';
    memory.set(key, { url, at: Date.now() });
    entry.resolvers.forEach((resolve) => resolve(url));
  }
  persist();
}