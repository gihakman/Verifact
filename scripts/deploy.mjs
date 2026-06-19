// Deploy the Verifact contract to Testnet Bradbury using genlayer-js.
//
//   npm install            # in repo root (installs genlayer-js + dotenv)
//   npm run deploy
//
// Requires ACCOUNT_PRIVATE_KEY in .env (a funded Bradbury account).
// Optional: FEE_WEI (constructor fee per request, in wei; default 0 = free).
//
// Never logs the private key. Prints only the deployed contract address.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import "dotenv/config";
import { createClient, createAccount } from "genlayer-js";
import { testnetBradbury } from "genlayer-js/chains";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function fail(msg) {
  console.error(`\n✗ ${msg}\n`);
  process.exit(1);
}

const pk = process.env.ACCOUNT_PRIVATE_KEY;
if (!pk || !/^0x[0-9a-fA-F]{64}$/.test(pk)) {
  fail("ACCOUNT_PRIVATE_KEY missing or malformed in .env (expected 0x + 64 hex chars).");
}
const feeWei = BigInt(process.env.FEE_WEI ?? "0");

const account = createAccount(pk);
const client = createClient({ chain: testnetBradbury, account });

const code = new Uint8Array(readFileSync(path.join(ROOT, "contracts/verifact.py")));

console.log("Deploying Verifact to Testnet Bradbury…");
console.log(`  deployer:   ${account.address}`);
console.log(`  fee_per_request: ${feeWei} wei`);

try {
  if (typeof client.initializeConsensusSmartContract === "function") {
    await client.initializeConsensusSmartContract();
  }

  const txHash = await client.deployContract({ code, args: [feeWei] });
  console.log(`  tx:         ${txHash}`);

  const receipt = await client.waitForTransactionReceipt({
    hash: txHash,
    status: "FINALIZED",
    retries: 200,
  });

  // On Bradbury the deployed address is in the decoded tx data.
  const address =
    receipt?.txDataDecoded?.contractAddress ??
    receipt?.data?.contract_address ??
    null;

  if (!address) {
    fail(
      "Deployment finalized but no contract address found. Inspect the receipt:\n" +
        JSON.stringify(receipt, null, 2),
    );
  }

  console.log(`\n✓ Verifact deployed at: ${address}`);
  console.log(`  Explorer: https://explorer-bradbury.genlayer.com`);
  console.log(`\nNext: put this in frontend/.env`);
  console.log(`  VITE_CONTRACT_ADDRESS=${address}\n`);
} catch (e) {
  fail(`Deployment failed: ${e instanceof Error ? e.message : String(e)}`);
}
