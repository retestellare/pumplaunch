import * as StellarSdk from '@stellar/stellar-sdk';
import { BASE_FEE, NETWORK_PASSPHRASE, loadAccount, signAndSubmit } from '@/lib/stellar';

export const DONATION_ADDRESS = 'GB4C2S5RAAVP55PT2BBTKHGDPNZD6326UVLETBT3M4FK2G6LRM7QNQNY';
export const DONATION_PRESETS = [5, 10, 25];

// One wallet approval: a plain XLM payment from the connected wallet to the
// project's donation address.
export async function sendDonation(walletAddress, amount) {
  const account = await loadAccount(walletAddress);
  if (!account) throw new Error('This wallet has no activity on Stellar mainnet yet.');

  // An address that has never been funded cannot receive a payment: the first
  // donation has to activate it, which the network only allows from 1 XLM up.
  const value = Number(amount).toFixed(7);
  const active = await loadAccount(DONATION_ADDRESS);
  if (!active && Number(amount) < 1) {
    throw new Error('The first donation activates the donation address and must be at least 1 XLM.');
  }

  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      active
        ? StellarSdk.Operation.payment({
            destination: DONATION_ADDRESS,
            asset: StellarSdk.Asset.native(),
            amount: value,
          })
        : StellarSdk.Operation.createAccount({
            destination: DONATION_ADDRESS,
            startingBalance: value,
          })
    )
    .addMemo(StellarSdk.Memo.text('Donation'))
    .setTimeout(180)
    .build();

  return signAndSubmit(tx);
}

const HORIZON_URL = 'https://horizon.stellar.org';

// The donor wall reads straight from the chain: every XLM payment the project
// address received, newest first, so no entry can be faked.
export async function fetchDonations(limit = 40) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(
      `${HORIZON_URL}/accounts/${DONATION_ADDRESS}/payments?order=desc&limit=200`,
      { signal: controller.signal }
    );
    if (!res.ok) return [];
    const data = await res.json();
    return (data?._embedded?.records || [])
      .filter(
        (r) =>
          (r.type === 'payment' && r.asset_type === 'native' && r.to === DONATION_ADDRESS) ||
          (r.type === 'create_account' && r.account === DONATION_ADDRESS)
      )
      .map((r) => ({
        id: r.id,
        from: r.from || r.funder,
        amount: Number(r.amount ?? r.starting_balance),
        at: r.created_at,
        tx: r.transaction_hash,
      }))
      .slice(0, limit);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}