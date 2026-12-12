// Wallets and explorers read the asset registry from
// https://pumplaunch.app/.well-known/stellar.toml, which this app serves as a
// static file. Regenerate it from the live registry before every build, so a
// token launched since the last publish still appears there with its logo.
// A failed fetch keeps the existing file: a build is never blocked by it.
import { writeFile } from 'node:fs/promises';

const SOURCE = 'https://stellarlaunch.base44.app/functions/stellarToml';
const TARGET = new URL('../public/.well-known/stellar.toml', import.meta.url);

try {
  const res = await fetch(SOURCE, { signal: AbortSignal.timeout(8000) });
  const toml = await res.text();
  if (!res.ok || !toml.includes('[[CURRENCIES]]')) {
    throw new Error(`registry unavailable (${res.status})`);
  }
  await writeFile(TARGET, toml);
  console.log('stellar.toml refreshed');
} catch (error) {
  console.warn(`stellar.toml left as-is: ${error.message}`);
}