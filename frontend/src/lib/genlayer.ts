import { createClient } from "genlayer-js";
import { testnetBradbury } from "genlayer-js/chains";
import type { GenLayerClient } from "genlayer-js/types";

// Read-only client — talks directly to the GenLayer RPC, no wallet needed.
let _readClient: GenLayerClient<typeof testnetBradbury> | null = null;

export function getReadClient(): GenLayerClient<typeof testnetBradbury> {
  if (!_readClient) {
    _readClient = createClient({ chain: testnetBradbury });
  }
  return _readClient;
}

/**
 * Ensure the connected wallet is on Testnet Bradbury (chain id 4221).
 *
 * We do NOT use genlayer-js's `client.connect()` here: it hard-requires
 * MetaMask Snaps (`wallet_getSnaps`), which Privy's embedded wallet does not
 * implement (throws "method [wallet_getSnaps] doesn't has corresponding
 * handler"). Transaction signing itself does not need the Snap — genlayer-js
 * routes `eth_sendTransaction` through the EIP-1193 provider when the account
 * is an address string — so we only need the wallet on the right chain, which
 * we do with the standard `wallet_switchEthereumChain` / `wallet_addEthereumChain`
 * methods that Privy supports.
 */
async function ensureBradbury(provider: Eip1193Provider): Promise<void> {
  const chainIdHex = `0x${testnetBradbury.id.toString(16)}`;
  let current: string;
  try {
    current = (await provider.request({ method: "eth_chainId" })) as string;
  } catch {
    // Some embedded wallets don't expose eth_chainId reliably; try switching
    // unconditionally as a best effort.
    current = "0x0";
  }
  if (current.toLowerCase() === chainIdHex.toLowerCase()) return;
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: chainIdHex }],
    });
  } catch (err) {
    // 4902 = chain not added to the wallet; add it then switch.
    const code = (err as { code?: number })?.code ?? 0;
    const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
    if (code === 4902 || msg.includes("unrecognized chain") || msg.includes("add chain")) {
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: chainIdHex,
            chainName: testnetBradbury.name,
            nativeCurrency: testnetBradbury.nativeCurrency,
            rpcUrls: testnetBradbury.rpcUrls.default.http,
            blockExplorerUrls: testnetBradbury.blockExplorers
              ? [testnetBradbury.blockExplorers.default.url]
              : [],
          },
        ],
      });
    } else {
      throw err;
    }
  }
}

interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

// Write client — signs through the connected wallet's EIP-1193 provider
// (Privy). The wallet is switched to Bradbury before sending transactions.
export async function getWriteClient(
  address: `0x${string}`,
  provider: unknown,
): Promise<GenLayerClient<typeof testnetBradbury>> {
  const eip = provider as Eip1193Provider;
  await ensureBradbury(eip);
  const client = createClient({
    chain: testnetBradbury,
    account: address,
    // genlayer-js routes eth_sendTransaction through this provider when the
    // account is an address string (see getCustomTransportConfig).
    provider: provider as never,
  });
  return client;
}
