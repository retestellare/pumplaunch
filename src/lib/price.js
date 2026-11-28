// Every quote in the app is in XLM (the Stellar DEX pairs tokens against it),
// so one formatter keeps the home list, the ticker and the token page reading
// the exact same number for the same token.
export function formatXlmPrice(price) {
  if (price == null || price === '') return '—';
  const n = Number(price);
  if (isNaN(n)) return '—';
  return `${n.toFixed(8)} XLM`;
}