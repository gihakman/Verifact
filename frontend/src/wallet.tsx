import { usePrivy, useWallets } from "@privy-io/react-auth";
import { useCallback } from "react";
import { motion } from "framer-motion";
import { getWriteClient } from "./lib/genlayer";
import { shortAddr } from "./lib/format";
import type { GenLayerClient } from "genlayer-js/types";

export interface Wallet {
  ready: boolean;
  authenticated: boolean;
  address?: `0x${string}`;
  login: () => void;
  logout: () => void;
  /** Build a genlayer-js write client from the connected wallet. */
  getClient: () => Promise<GenLayerClient<never>>;
}

export function useWallet(): Wallet {
  const { ready, authenticated, login, logout } = usePrivy();
  const { wallets } = useWallets();
  const wallet = wallets[0];
  const address = wallet?.address as `0x${string}` | undefined;

  const getClient = useCallback(async () => {
    if (!wallet || !address) throw new Error("No wallet connected");
    const provider = await wallet.getEthereumProvider();
    return (await getWriteClient(address, provider)) as unknown as GenLayerClient<never>;
  }, [wallet, address]);

  return { ready, authenticated, address, login, logout, getClient };
}

export function WalletButton() {
  const { ready, authenticated, address, login, logout } = useWallet();

  if (!ready) {
    return <span className="muted">Loading…</span>;
  }
  if (!authenticated || !address) {
    return (
      <motion.button
        className="btn btn-primary"
        onClick={login}
        whileTap={{ scale: 0.97 }}
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3 }}
      >
        Connect wallet
      </motion.button>
    );
  }
  return (
    <motion.div
      className="row"
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <span className="wallet-pill">
        <span className="pulse" />
        {shortAddr(address, 4)}
      </span>
      <button className="btn btn-ghost btn-sm" onClick={logout}>
        Disconnect
      </button>
    </motion.div>
  );
}
