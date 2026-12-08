// Pictures the app itself uploaded live in its own storage folder. A share card
// recorded on a public record has to be one of them: a link to any other host
// would put a stranger's picture under the app's name.
const APP_ID = Deno.env.get('BASE44_APP_ID') || '6aa9bbacb0994d71286ed596';
const STORAGE_HOSTS = ['media.base44.com', 'base44.app'];

export function isAppStorageUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(String(raw || ''));
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  const host = url.hostname.toLowerCase();
  if (!STORAGE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return false;
  // Both shapes the platform hands back end with the app's own public folder.
  return url.pathname.includes(`/public/${APP_ID}/`);
}