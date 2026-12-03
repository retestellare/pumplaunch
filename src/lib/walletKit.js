import { StellarWalletsKit } from '@creit.tech/stellar-wallets-kit/sdk';
import { defaultModules } from '@creit.tech/stellar-wallets-kit/modules/utils';
import { WalletConnectModule } from '@creit.tech/stellar-wallets-kit/modules/wallet-connect';
import { Networks } from '@stellar/stellar-sdk';

const WC_PROJECT_ID = '0c8b27173f9a34e04c7eb45dbe2e33bb';

let initialized = false;

export function ensureKitInit() {
  if (initialized) return;
  const walletConnect = new WalletConnectModule({ projectId: WC_PROJECT_ID });
  // The kit fires the active module's disconnect without awaiting it, so a
  // WalletConnect module that never started rejects on its own ("WalletConnect
  // is not running yet") and no caller can catch it. Close over that here: with
  // no live session there is simply nothing to disconnect.
  const closeWalletConnect = walletConnect.disconnect.bind(walletConnect);
  walletConnect.disconnect = async () => {
    try {
      await closeWalletConnect();
    } catch {
      /* no live WalletConnect session — nothing to close */
    }
  };
  StellarWalletsKit.init({
    modules: [...defaultModules(), walletConnect],
    network: Networks.PUBLIC,
  });
  initialized = true;
}

export { StellarWalletsKit };