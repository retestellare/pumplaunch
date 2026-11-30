// The public links a creator publishes on their token page. The server stores
// them normalized; these helpers only shape them for display and drop anything
// that is not a plain web address, so a stored value can never become a
// javascript: href.

function safeUrl(raw) {
  const value = String(raw || '').trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url;
  } catch {
    return null;
  }
}

export function hostOf(raw) {
  const url = safeUrl(raw);
  return url ? url.hostname.replace(/^www\./, '') : '';
}

export function safeLink(raw) {
  const url = safeUrl(raw);
  return url ? url.toString() : null;
}

export function tokenLinkList(token) {
  const items = [];
  const website = safeLink(token?.website_url);
  if (website) items.push({ key: 'website', label: 'Website', host: hostOf(website), href: website });
  const telegram = safeLink(token?.telegram_url);
  if (telegram) items.push({ key: 'telegram', label: 'Telegram', host: hostOf(telegram), href: telegram });
  const x = safeLink(token?.x_url);
  if (x) items.push({ key: 'x', label: 'X', host: hostOf(x), href: x });
  return items;
}