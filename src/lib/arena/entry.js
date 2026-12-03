import { BASE_FEE, NETWORK_PASSPHRASE, StellarSdk, loadAccount, signAndSubmit } from '@/lib/stellar';

// The entry is paid on-chain, in the token the player fights with, straight to
// the arena pool wallet. The wallet shows the amount before it signs, and the
// server then reads the payment back from Horizon before it opens the run.
export async function payArenaEntry({ wallet, token, amount, poolAddress }) {
  if (!poolAddress) throw new Error('The arena pool is not available right now.');
  const account = await loadAccount(wallet);
  if (!account) throw new Error('This wallet has no Stellar account yet.');

  const asset = new StellarSdk.Asset(token.asset_code, token.issuer);
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      StellarSdk.Operation.payment({
        destination: poolAddress,
        asset,
        amount: Number(amount).toFixed(7),
      })
    )
    .addMemo(StellarSdk.Memo.text('arena entry'))
    .setTimeout(180)
    .build();

  const result = await signAndSubmit(tx);
  if (!result?.hash) throw new Error('The entry payment did not return a transaction hash.');
  return result.hash;
}