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