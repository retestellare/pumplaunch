import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { ADDRESS_RE, proofIsValid } from '../../shared/walletProof.ts';

// A token's public links are published by the wallet that launched it, and only
// after that wallet proves it is held on the caller's device. Launch records were
// written before anyone signed in (their owner is "anonymous"), so the creator
// cannot update them through the entity's row rules: the save runs here with the
// service role, once ownership of the launching wallet is proven.

const ADMIN_WALLET = 'GBFMX2KMTEFL4ORYKSXVLGNLC3F5WTOEGSXBMVX7QANDSDAH35ULOARU';

// Only plain web addresses are stored: a javascript: or data: link would run in
// every visitor's page.
const EXPECTED_HOSTS: Record<string, string[]> = {
  telegram_url: ['t.me', 'telegram.me'],
  x_url: ['x.com', 'twitter.com'],
};

function normalizeUrl(raw: any, key: string): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (value.length > 300) throw new Error('That link is too long');

  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error(`"${value}" is not a valid link`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Links must start with https://');
  }

  const hosts = EXPECTED_HOSTS[key] || [];
  if (hosts.length) {
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (!hosts.some((h) => host === h || host.endsWith(`.${h}`))) {
      throw new Error(`That link must point to ${hosts[0]}`);
    }
  }
  return url.toString();
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const payload = await req.json().catch(() => ({}));
    const tokenId = String(payload?.token_id || '');
    const wallet = String(payload?.wallet || '');

    if (!tokenId) return Response.json({ error: 'token_id is required' }, { status: 400 });
    if (!ADDRESS_RE.test(wallet)) return Response.json({ error: 'A valid wallet is required' }, { status: 400 });
    if (!proofIsValid(wallet, payload?.proof, 'token-links')) {
      return Response.json({ error: 'This wallet has not unlocked token editing on this device' }, { status: 401 });
    }

    const db = base44.asServiceRole.entities;
    const token = await db.Token.get(tokenId).catch((e) => (e?.status === 404 ? null : Promise.reject(e)));
    if (!token) return Response.json({ error: 'Token not found' }, { status: 404 });

    // The launching wallet owns the token's public presentation; the platform
    // admin may also correct it.
    if (token.creator !== wallet && wallet !== ADMIN_WALLET) {
      return Response.json({ error: 'Only the wallet that launched or imported this token can edit its links' }, { status: 403 });
    }

    let links;
    try {
      links = {
        website_url: normalizeUrl(payload?.website_url, 'website_url'),
        telegram_url: normalizeUrl(payload?.telegram_url, 'telegram_url'),
        x_url: normalizeUrl(payload?.x_url, 'x_url'),
      };
    } catch (error) {
      return Response.json({ error: error?.message || 'That link is not valid' }, { status: 400 });
    }

    await db.Token.update(tokenId, links);
    return Response.json({ links });
  } catch (error) {
    return Response.json({ error: error?.message || 'Saving the links failed' }, { status: 500 });
  }
}