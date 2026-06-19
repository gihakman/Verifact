import { useCallback, useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  PRIVY_APP_ID,
  CONTRACT_ADDRESS,
  FAUCET_URL,
  EXPLORER_BASE,
} from "./config";
import {
  readFee,
  readCount,
  readRecent,
  readByRequester,
  type Attestation,
} from "./lib/contract";
import { formatGEN, shortAddr } from "./lib/format";
import { StatCard, AttestationTable, AttestationDetail } from "./components";
import { NewAttestation } from "./NewAttestation";
import { WalletButton, useWallet } from "./wallet";
import { IconShield, IconHash, IconGauge, IconGlobe, IconSpark } from "./icons";
import { LogoGlyph, IconGitHub, IconX } from "./logo";

const REPO_URL = "https://github.com/gihakman/Verifact";
const X_URL = "https://x.com/gihakman";

const privyEnabled = Boolean(PRIVY_APP_ID);
const contractSet = Boolean(CONTRACT_ADDRESS);
const ease = [0.16, 1, 0.3, 1] as const;

type View = "overview" | "mine";

export default function App() {
  const [view, setView] = useState<View>("overview");
  const [fee, setFee] = useState<bigint | null>(null);
  const [count, setCount] = useState<number>(0);
  const [recent, setRecent] = useState<Attestation[]>([]);
  const [selected, setSelected] = useState<Attestation | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!contractSet) return;
    setLoading(true);
    setLoadError(null);
    try {
      // Sequential (not parallel) to stay under the RPC's gen_call rate limit.
      const f = await readFee();
      setFee(f);
      const c = await readCount();
      setCount(c);
      const r = await readRecent(25);
      setRecent(r);
    } catch (e) {
      console.error("load failed", e);
      setLoadError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const shown = recent.filter((a) => a.claim_present).length;

  return (
    <div className="site">
      <nav className="nav">
        <div className="nav-inner">
          <div className="brand">
            <div className="brand-mark"><LogoGlyph /></div>
            <div className="brand-name">Verifact</div>
          </div>
          <div className="nav-right">
            <div className="segmented">
              {(["overview", "mine"] as View[]).map((v) => (
                <button
                  key={v}
                  className={`seg ${view === v ? "active" : ""}`}
                  onClick={() => setView(v)}
                >
                  {view === v && (
                    <motion.span
                      layoutId="seg-bg"
                      className="seg-bg"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    />
                  )}
                  {v === "overview" ? "Overview" : "My attestations"}
                </button>
              ))}
            </div>
            <button className="btn btn-ghost btn-sm" onClick={refresh} disabled={loading}>
              {loading ? <span className="spinner" style={{ borderColor: "#cdd3dc", borderTopColor: "#635bff" }} /> : "Refresh"}
            </button>
            {privyEnabled && <WalletButton />}
            <span className="nav-sep" />
            <a href={REPO_URL} target="_blank" rel="noreferrer" aria-label="GitHub" className="social">
              <IconGitHub />
            </a>
            <a href={X_URL} target="_blank" rel="noreferrer" aria-label="X (Twitter)" className="social">
              <IconX />
            </a>
          </div>
        </div>
      </nav>

      <header className="hero">
        <motion.div
          className="hero-inner"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease }}
        >
          <span className="eyebrow">
            <IconSpark className="stat-ico" /> Powered by GenLayer · Testnet Bradbury
          </span>
          <h1>
            Prove what a web page <span className="grad">actually shows</span>
          </h1>
          <p>
            Submit a URL and a question. Independent AI validators render the page,
            analyze it, and reach consensus — recorded on-chain as an immutable,
            shareable attestation.
          </p>
        </motion.div>
      </header>

      <main className="page">
        {loadError && (
          <div className="banner banner-bad">
            <IconShield className="nav-ico" />
            <span>
              <strong>Could not read the contract.</strong> {loadError}
            </span>
          </div>
        )}
        {!contractSet && (
          <div className="banner banner-warn">
            <IconShield className="nav-ico" />
            <span>
              <strong>Contract address not set.</strong> Set{" "}
              <span className="mono">VITE_CONTRACT_ADDRESS</span> in{" "}
              <span className="mono">frontend/.env</span>.
            </span>
          </div>
        )}
        {!privyEnabled && (
          <div className="banner banner-warn">
            <IconShield className="nav-ico" />
            <span>
              <strong>Wallet not configured.</strong> Set{" "}
              <span className="mono">VITE_PRIVY_APP_ID</span> in{" "}
              <span className="mono">frontend/.env</span> to enable requests. The
              dashboard below is live and read-only.
            </span>
          </div>
        )}

        <div className="stat-grid">
          <StatCard label="Total attestations" countTo={count} hint="On-chain, immutable" icon={<IconHash className="stat-ico" />} grad index={0} />
          <StatCard label="Fee per request" value={fee != null ? `${formatGEN(fee)} GEN` : "—"} hint="Paid to the contract" icon={<IconGauge className="stat-ico" />} index={1} />
          <StatCard label="Claims shown (recent)" value={`${shown}/${recent.length}`} hint="Pages that displayed the claim" icon={<IconShield className="stat-ico" />} index={2} />
          <StatCard label="Network" value="Bradbury" hint="GenLayer testnet" icon={<IconGlobe className="stat-ico" />} index={3} />
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={view}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.3, ease }}
          >
            {view === "overview" ? (
              <div className="layout-2col">
                <div className="card">
                  <div className="section-head">
                    <div>
                      <h2>Recent attestations</h2>
                      <div className="sub">Latest consensus results across all users</div>
                    </div>
                  </div>
                  <AttestationTable rows={recent} onSelect={setSelected} />
                </div>
                <div style={{ display: "grid", gap: 22 }}>
                  {privyEnabled ? <NewAttestation fee={fee} onCreated={refresh} /> : <SetupCard />}
                  <AnimatePresence>
                    {selected && <AttestationDetail a={selected} onClose={() => setSelected(null)} />}
                  </AnimatePresence>
                </div>
              </div>
            ) : privyEnabled ? (
              <MyAttestations onSelect={setSelected} selected={selected} onClose={() => setSelected(null)} />
            ) : (
              <SetupCard />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="foot">
        <div className="foot-inner">
          <div className="foot-left">
            Verifact · Testnet Bradbury
            {contractSet && (
              <>
                {" "}
                ·{" "}
                <a
                  href={`${EXPLORER_BASE}/address/${CONTRACT_ADDRESS}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mono"
                >
                  {shortAddr(CONTRACT_ADDRESS, 6)}
                </a>
              </>
            )}{" "}
            · <a href={EXPLORER_BASE} target="_blank" rel="noreferrer">Explorer</a> ·{" "}
            <a href={FAUCET_URL} target="_blank" rel="noreferrer">Faucet</a>
          </div>
          <div className="foot-social">
            <a href={REPO_URL} target="_blank" rel="noreferrer" aria-label="GitHub" className="social">
              <IconGitHub />
            </a>
            <a href={X_URL} target="_blank" rel="noreferrer" aria-label="X (Twitter)" className="social">
              <IconX />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

function SetupCard() {
  return (
    <div className="card">
      <div className="section-head">
        <h2>Get started</h2>
      </div>
      <div className="card-body">
        <p className="muted" style={{ marginTop: 0 }}>
          Configure your environment to enable wallet connection and attestation
          requests:
        </p>
        <ol className="muted" style={{ paddingLeft: 18, lineHeight: 1.9 }}>
          <li>
            Set <span className="mono">VITE_PRIVY_APP_ID</span> and{" "}
            <span className="mono">VITE_CONTRACT_ADDRESS</span> in{" "}
            <span className="mono">frontend/.env</span>
          </li>
          <li>Get test GEN from the faucet</li>
          <li>Connect your wallet and request an attestation</li>
        </ol>
      </div>
    </div>
  );
}

function MyAttestations({
  onSelect,
  selected,
  onClose,
}: {
  onSelect: (a: Attestation) => void;
  selected: Attestation | null;
  onClose: () => void;
}) {
  const { authenticated, address, login } = useWallet();
  const [rows, setRows] = useState<Attestation[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!address) return;
    setLoading(true);
    readByRequester(address)
      .then(setRows)
      .catch((e) => console.error(e))
      .finally(() => setLoading(false));
  }, [address]);

  if (!authenticated || !address) {
    return (
      <div className="card">
        <div className="empty">
          <div className="big">Connect your wallet</div>
          <div style={{ marginBottom: 14 }}>
            Connect to view attestations you have requested.
          </div>
          <button className="btn btn-primary" onClick={login}>
            Connect wallet
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="layout-2col">
      <div className="card">
        <div className="section-head">
          <div>
            <h2>My attestations</h2>
            <div className="sub mono">{shortAddr(address, 6)}</div>
          </div>
          {loading && <span className="spinner" style={{ borderColor: "#cdd3dc", borderTopColor: "#635bff" }} />}
        </div>
        <AttestationTable rows={rows} onSelect={onSelect} emptyHint="Attestations you request will appear here." />
      </div>
      <div>
        <AnimatePresence>
          {selected && <AttestationDetail a={selected} onClose={onClose} />}
        </AnimatePresence>
      </div>
    </div>
  );
}
