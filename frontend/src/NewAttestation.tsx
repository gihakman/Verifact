import { useState } from "react";
import { motion } from "framer-motion";
import { useWallet } from "./wallet";
import { requestAttestation } from "./lib/contract";
import { formatGEN } from "./lib/format";

const TEMPLATES = [
  "Does this page state a maximum token supply?",
  "Does this page promise a specific APY?",
  "Does this page list an audit by a named firm?",
  "Does this page guarantee that allocations will not be diluted?",
];

type Phase = "idle" | "submitting" | "consensus" | "done" | "error";

export function NewAttestation({
  fee,
  onCreated,
}: {
  fee: bigint | null;
  onCreated: () => void;
}) {
  const { ready, authenticated, login, getClient } = useWallet();
  const [url, setUrl] = useState("");
  const [question, setQuestion] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [lastTx, setLastTx] = useState<string | null>(null);

  const busy = phase === "submitting" || phase === "consensus";
  const canSubmit =
    ready && authenticated && url.trim() && question.trim() && fee != null && !busy;

  async function submit() {
    setError(null);
    setLastTx(null);
    try {
      const client = await getClient();
      const res = await requestAttestation(
        client,
        url.trim(),
        question.trim(),
        fee ?? 0n,
        (s) => setPhase(s),
      );
      setLastTx(res.txHash);
      if (res.success) {
        setPhase("done");
        setUrl("");
        setQuestion("");
        onCreated();
      } else {
        setPhase("error");
        setError("Consensus did not finalize with a result. No attestation was created.");
      }
    } catch (e) {
      setPhase("error");
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <motion.div
      className="card"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="section-head">
        <div>
          <h2>New attestation</h2>
          <div className="sub">Validators reach consensus on what the page shows</div>
        </div>
        {fee != null && (
          <span className="badge badge-neutral">Fee: {formatGEN(fee)} GEN</span>
        )}
      </div>
      <div className="card-body">
        <div className="field">
          <label>Page URL</label>
          <input
            className="input"
            placeholder="https://example.com/tokenomics"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={busy}
          />
        </div>
        <div className="field">
          <label>Question — does the page SHOW this?</label>
          <textarea
            className="textarea"
            placeholder="Does this page state that the maximum supply is 21,000,000 tokens?"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={busy}
          />
          <div className="chips">
            {TEMPLATES.map((t) => (
              <button
                key={t}
                type="button"
                className="chip"
                onClick={() => setQuestion(t)}
                disabled={busy}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="help">
            Verifact attests to what a page <strong>shows</strong>, not whether the
            claim is true. Prefer stable content over volatile values.
          </div>
        </div>

        {!authenticated ? (
          <motion.button
            className="btn btn-primary"
            onClick={login}
            disabled={!ready}
            whileTap={{ scale: 0.98 }}
          >
            Connect wallet to request
          </motion.button>
        ) : (
          <motion.button
            className="btn btn-primary"
            onClick={submit}
            disabled={!canSubmit}
            whileTap={{ scale: 0.98 }}
          >
            {busy ? <span className="spinner" /> : "Request attestation"}
          </motion.button>
        )}

        {phase !== "idle" && (
          <ul className="steps">
            <li className={stepCls(phase, "submitting")}>
              <span className="s-dot" /> Submitting transaction & paying fee
            </li>
            <li className={stepCls(phase, "consensus")}>
              <span className="s-dot" /> Validators rendering & reaching consensus
            </li>
            <li className={stepCls(phase, "done")}>
              <span className="s-dot" /> Attestation finalized on-chain
            </li>
          </ul>
        )}

        {error && <div className="banner banner-bad" style={{ marginTop: 14 }}>{error}</div>}
        {lastTx && (
          <div className="help" style={{ marginTop: 10 }}>
            Tx: <span className="mono">{lastTx}</span>
          </div>
        )}
      </div>
    </motion.div>
  );
}

function stepCls(phase: Phase, step: "submitting" | "consensus" | "done"): string {
  const order: Phase[] = ["submitting", "consensus", "done"];
  const pi = order.indexOf(phase);
  const si = order.indexOf(step);
  if (phase === "done" || pi > si) return "done";
  if (pi === si) return "active";
  return "";
}
