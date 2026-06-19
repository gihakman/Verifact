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
