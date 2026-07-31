import { useEffect, useRef, useState } from "react";
import { motion, useInView, animate } from "framer-motion";
import type { Attestation } from "./lib/contract";
import { shortAddr, timeAgo, hostOf } from "./lib/format";
import { EXPLORER_BASE } from "./config";

export function ClaimBadge({ present }: { present: boolean }) {
  return present ? (
    <span className="badge badge-ok">
      <span className="d" /> Shown
    </span>
  ) : (
    <span className="badge badge-bad">
      <span className="d" /> Not shown
    </span>
  );
}

export function ConfidenceBadge({ level }: { level: string }) {
  const cls =
    level === "high" ? "badge-ok" : level === "medium" ? "badge-warn" : "badge-neutral";
  return <span className={`badge ${cls}`}>{level || "low"}</span>;
}

/** Smoothly counts up to a numeric value when scrolled into view. */
function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    if (!inView) return;
    const controls = animate(0, value, {
      duration: 0.9,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setDisplay(Math.round(v)),
    });
    return () => controls.stop();
  }, [inView, value]);
  return <span ref={ref}>{display}</span>;
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  countTo,
  grad,
  index = 0,
}: {
  label: string;
  value?: React.ReactNode;
  hint?: string;
  icon?: React.ReactNode;
  countTo?: number;
  grad?: boolean;
  index?: number;
}) {
  return (
    <motion.div
      className="card stat"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: index * 0.07, ease: [0.16, 1, 0.3, 1] }}
      whileHover={{ y: -3, transition: { duration: 0.2 } }}
    >
      <div className="label">
        {icon}
        {label}
      </div>
      <div className={`value ${grad ? "grad" : ""}`}>
        {countTo != null ? <CountUp value={countTo} /> : value}
      </div>
      {hint && <div className="hint">{hint}</div>}
    </motion.div>
  );
}

export function AttestationTable({
  rows,
  onSelect,
  emptyHint,
}: {
  rows: Attestation[];
  onSelect: (a: Attestation) => void;
  emptyHint?: string;
}) {
  if (rows.length === 0) {
    return (
      <div className="empty">
        <div className="big">No attestations yet</div>
        <div>{emptyHint ?? "Requested attestations will appear here."}</div>
      </div>
    );
  }
  return (
    <table className="table">
      <thead>
        <tr>
          <th>#</th>
          <th>Page</th>
          <th>Question</th>
          <th>Result</th>
          <th>Confidence</th>
          <th>When</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((a, i) => (
          <motion.tr
            key={a.id}
            onClick={() => onSelect(a)}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: Math.min(i * 0.035, 0.4) }}
            whileHover={{ backgroundColor: "rgba(99,91,255,0.045)" }}
          >
            <td className="mono muted">{a.id}</td>
            <td className="url-cell" title={a.url}>
              {hostOf(a.url)}
            </td>
            <td className="q-cell truncate" title={a.question}>
              {a.question}
            </td>
            <td>
              <ClaimBadge present={a.claim_present} />
            </td>
            <td>
              <ConfidenceBadge level={a.confidence} />
            </td>
            <td className="muted">{timeAgo(a.created_at)}</td>
          </motion.tr>
        ))}
      </tbody>
    </table>
  );
}

export function AttestationDetail({
  a,
  onClose,
}: {
  a: Attestation;
  onClose: () => void;
}) {
  const shareUrl = `${window.location.origin}${window.location.pathname}#/a/${a.id}`;
  const hasCapture = Boolean(a.screenshot_b64);
  const captureSrc = hasCapture ? `data:image/png;base64,${a.screenshot_b64}` : null;
  // Integrity check, run client-side: re-hash the stored capture and compare
  // to the on-chain screenshot_hash. Proves the capture is integrity-bound.
  const [integrity, setIntegrity] = useState<"pending" | "ok" | "mismatch" | "error">(
    "pending",
  );
  useEffect(() => {
    let cancelled = false;
    async function verify() {
      if (!hasCapture) {
        setIntegrity("pending");
        return;
      }
      try {
        const bin = atob(a.screenshot_b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        const hex = Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
        if (cancelled) return;
        setIntegrity(hex === a.screenshot_hash ? "ok" : "mismatch");
      } catch {
        if (!cancelled) setIntegrity("error");
      }
    }
    verify();
    return () => {
      cancelled = true;
    };
  }, [a.screenshot_b64, a.screenshot_hash, hasCapture]);

  return (
    <motion.div
      className="card"
      initial={{ opacity: 0, y: 14, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 10, scale: 0.985 }}
      transition={{ type: "spring", stiffness: 320, damping: 30 }}
    >
      <div className="section-head">
        <div>
          <h2>Attestation #{a.id}</h2>
          <div className="sub">Immutable on-chain record</div>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="card-body">
        <div className="row" style={{ marginBottom: 18, gap: 8 }}>
          <ClaimBadge present={a.claim_present} />
          <ConfidenceBadge level={a.confidence} />
          <span className="badge badge-neutral">{a.status}</span>
        </div>
        <dl className="kv">
          <dt>URL</dt>
          <dd>
            <a href={a.url} target="_blank" rel="noreferrer">
              {a.url}
            </a>
          </dd>
          <dt>Question</dt>
          <dd>{a.question}</dd>
          <dt>Supporting text</dt>
          <dd>{a.exact_text || <span className="muted">—</span>}</dd>
          <dt>Caveats</dt>
          <dd>{a.caveats || <span className="muted">None noted</span>}</dd>
          <dt>Requester</dt>
          <dd className="mono">{shortAddr(a.requester, 6)}</dd>
          <dt>Screenshot hash</dt>
          <dd className="mono truncate" title={a.screenshot_hash}>
            {a.screenshot_hash || "—"}
          </dd>
          <dt>Captured screenshot</dt>
          <dd>
            {captureSrc ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <img
                  src={captureSrc}
                  alt={`Screenshot captured for attestation #${a.id}`}
                  style={{
                    maxWidth: "100%",
                    border: "1px solid #232a36",
                    borderRadius: 8,
                  }}
                />
                <span className="muted" style={{ fontSize: 12 }}>
                  Integrity:{" "}
                  {integrity === "ok"
                    ? "verified — sha256 matches on-chain hash"
                    : integrity === "mismatch"
                      ? "MISMATCH — capture hash does not match on-chain record"
                      : integrity === "error"
                        ? "could not verify"
                        : "verifying…"}
                </span>
              </div>
            ) : (
              <span className="muted">Capture not stored for this attestation.</span>
            )}
          </dd>
          <dt>Timestamp</dt>
          <dd>{a.created_at}</dd>
        </dl>
        <div className="row" style={{ marginTop: 20, gap: 8 }}>
          <button
            className="btn btn-sm"
            onClick={() => navigator.clipboard?.writeText(shareUrl)}
          >
            Copy share link
          </button>
          <a
            className="btn btn-sm btn-ghost"
            href={`${EXPLORER_BASE}/`}
            target="_blank"
            rel="noreferrer"
          >
            Open explorer
          </a>
        </div>
      </div>
    </motion.div>
  );
}
