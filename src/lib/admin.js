// The wallet that runs the platform's own tools (listing external assets).
export const ADMIN_WALLET = 'GBFMX2KMTEFL4ORYKSXVLGNLC3F5WTOEGSXBMVX7QANDSDAH35ULOARU';

export function isAdminWallet(address) {
  return String(address || '') === ADMIN_WALLET;
}