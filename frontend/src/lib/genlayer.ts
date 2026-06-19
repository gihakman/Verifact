import { createClient } from "genlayer-js";
import { testnetBradbury } from "genlayer-js/chains";
import type { GenLayerClient } from "genlayer-js/types";
import { NETWORK_NAME } from "../config";

// Read-only client — talks directly to the GenLayer RPC, no wallet needed.
let _readClient: GenLayerClient<typeof testnetBradbury> | null = null;

export function getReadClient(): GenLayerClient<typeof testnetBradbury> {
  if (!_readClient) {
    _readClient = createClient({ chain: testnetBradbury });
  }
  return _readClient;
}

// Write client — signs through the connected wallet's EIP-1193 provider
// (Privy). Must call `connect` to ensure the wallet is on Bradbury before
// sending transactions.
export async function getWriteClient(
  address: `0x${string}`,
  provider: unknown,
): Promise<GenLayerClient<typeof testnetBradbury>> {
  const client = createClient({
    chain: testnetBradbury,
    account: address,
    // genlayer-js accepts an EIP-1193 provider for browser-wallet signing.
    provider: provider as never,
  });
  await client.connect(NETWORK_NAME);
  return client;
}
