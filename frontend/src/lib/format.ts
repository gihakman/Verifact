export function shortAddr(a?: string, size = 4): string {
  if (!a) return "—";
  return a.length > 2 + size * 2 ? `${a.slice(0, 2 + size)}…${a.slice(-size)}` : a;
}

export function formatGEN(wei: bigint): string {
  const base = 10n ** 18n;
  const whole = wei / base;
  const frac = wei % base;
  if (frac === 0n) return `${whole}`;
  const fracStr = (frac + base).toString().slice(1).replace(/0+$/, "");
  return `${whole}.${fracStr}`;
}

export function timeAgo(iso: string): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const s = Math.floor((Date.now() - t) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/**
 * Turn any thrown value into a human-readable string.
 *
 * genlayer-js / ethers / viem throw *structured* objects on reverts, RPC
 * errors, and insufficient funds — not Error instances. Naive String(e) on
 * those yields "[object Object]" (rendered as "Object object"), which hides
 * the real failure. Walk the common error-bearing fields (.shortMessage,
 * .message, .details, .cause) and pick the most informative one.
 */
export function describeError(e: unknown): string {
  if (e == null) return "Unknown error";
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message || "Unknown error";

  if (typeof e === "object") {
    const any = e as Record<string, unknown>;
    // viem/ethers nested revert reason, e.g. "reverted with reason: X"
    const nested = any.reason;
    if (typeof nested === "string" && nested.trim()) return nested;
    for (const key of ["shortMessage", "message", "details", "data"] as const) {
      const v = any[key];
      if (typeof v === "string" && v.trim()) return v;
    }
    // GenLayer contract reverts often surface as { cause: { message } } or
    // { error: { message } }.
    const cause = (any.cause ?? any.error) as unknown;
    if (cause && cause !== e) {
      const inner = describeError(cause);
      if (inner && inner !== "Unknown error") return inner;
    }
    try {
      const json = JSON.stringify(e);
      // Only fall back to JSON if it actually says something useful.
      if (json && json !== "{}") return json;
    } catch {
      /* not serializable */
    }
  }

  try {
    return String(e);
  } catch {
    return "Unknown error";
  }
}
