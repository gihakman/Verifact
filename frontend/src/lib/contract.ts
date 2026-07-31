import { TransactionStatus, ExecutionResult } from "genlayer-js/types";
import type { GenLayerClient, TransactionHash } from "genlayer-js/types";
import { getReadClient } from "./genlayer";
import { CONTRACT_ADDRESS } from "../config";
import { describeError } from "./format";

export interface Attestation {
  id: string;
  requester: string;
  url: string;
  question: string;
  claim_present: boolean;
  exact_text: string;
  confidence: "high" | "medium" | "low" | string;
  caveats: string;
  screenshot_hash: string;
  screenshot_b64: string;
  created_at: string;
  status: string;
}

function addr(): `0x${string}` {
  if (!CONTRACT_ADDRESS) throw new Error("VITE_CONTRACT_ADDRESS is not set");
  return CONTRACT_ADDRESS;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retry a read on transient rate-limit errors with exponential backoff. */
async function withRetry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      const msg = (e instanceof Error ? e.message : String(e)).toLowerCase();
      const rateLimited =
        msg.includes("rate limit") ||
        msg.includes("exceeds defined limit") ||
        msg.includes("429");
      if (!rateLimited || i === tries - 1) throw e;
      await sleep(900 * (i + 1) + Math.random() * 400);
    }
  }
  throw lastErr;
}

async function read<T>(functionName: string, args: unknown[]): Promise<T> {
  return withRetry(() =>
    getReadClient().readContract({
      address: addr(),
      functionName,
      args: args as never,
    }) as Promise<T>,
  );
}

// ---- reads ----------------------------------------------------------------
export async function readFee(): Promise<bigint> {
  return BigInt(await read<string>("get_fee", []));
}

export async function readCount(): Promise<number> {
  return Number(await read<string>("get_attestation_count", []));
}

export async function readRecent(limit = 25): Promise<Attestation[]> {
  const res = await read<{ total: string; attestations: Attestation[] }>("get_recent", [limit]);
  return res.attestations ?? [];
}

export async function readByRequester(requester: string): Promise<Attestation[]> {
  const res = await read<{ requester: string; attestations: Attestation[] }>(
    "get_attestations_by",
    [requester],
  );
  return res.attestations ?? [];
}

export async function readAttestation(id: string | number): Promise<Attestation> {
  return read<Attestation>("get_attestation", [Number(id)]);
}

// ---- write ----------------------------------------------------------------
export interface RequestResult {
  txHash: string;
  success: boolean;
}

export async function requestAttestation(
  client: GenLayerClient<never>,
  url: string,
  question: string,
  fee: bigint,
  onStatus?: (s: "submitting" | "consensus" | "done") => void,
): Promise<RequestResult> {
  onStatus?.("submitting");
  const txHash = (await client.writeContract({
    address: addr(),
    functionName: "request_attestation",
    args: [url, question],
    value: fee,
  })) as unknown as TransactionHash;

  onStatus?.("consensus");
  const receipt = await client.waitForTransactionReceipt({
    hash: txHash,
    status: TransactionStatus.FINALIZED,
  });

  onStatus?.("done");
  const receiptAny = receipt as {
    txExecutionResultName?: string;
    failureReason?: unknown;
  };
  const success =
    receiptAny.txExecutionResultName === ExecutionResult.FINISHED_WITH_RETURN;

  if (!success) {
    // The transaction was finalized but not with a successful return — e.g. a
    // contract revert or consensus failure. Surface the real reason instead of
    // letting a raw structured object bubble up as "[object Object]".
    throw new Error(
      describeError(receiptAny.failureReason) ||
        "Attestation failed: consensus did not finalize with a successful result.",
    );
  }
  return { txHash: String(txHash), success };
}
