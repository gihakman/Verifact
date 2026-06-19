import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nodePolyfills } from "vite-plugin-node-polyfills";

// `base: "./"` makes asset URLs relative (required for Cloudflare Pages).
// nodePolyfills provides Buffer/process/global that web3 deps (viem, Privy,
// genlayer-js transitive deps) reference at runtime in the browser.
export default defineConfig({
  plugins: [
    react(),
    nodePolyfills({
      globals: { Buffer: true, global: true, process: true },
    }),
  ],
  base: "./",
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
  },
});
