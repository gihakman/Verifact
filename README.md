<div align="center">

<img src="frontend/public/favicon.svg" width="76" alt="Verifact" />

# Verifact

**Consensus-backed, on-chain attestations of what a web page shows.**

Verifact turns "the website said X" into trustless, immutable evidence — verified
by a network of independent AI validators, not a single screenshot or service.

</div>

---

## The problem

Projects publish claims on their websites — tokenomics, airdrop criteria, APY,
audit status, roadmap promises — and then quietly change them after people act.
A self-taken screenshot proves nothing: the counterparty dismisses it as faked.
There has been no way to create evidence of what a page displayed that the other
side cannot wave away.

## What Verifact does

A user submits a **URL** and a **yes/no question** about what the page shows
("Does this page state a maximum supply of 21,000,000 tokens?") and pays a small
fee in GEN. A leader validator and multiple independent validators each:

1. **Render** the live page in a browser environment and **capture a screenshot**.
2. **Analyze** the screenshot with a vision-capable LLM, returning a structured
   answer: `claim_present`, supporting text, confidence, and caveats.
3. **Reach consensus** under GenLayer's Equivalence Principle — they must agree on
   the boolean decision even when their wording differs.

The accepted result is written on-chain as an immutable, timestamped, shareable
attestation.

> Verifact attests to what a page **shows**, not whether a claim is **true**. That
> keeps the decision objective and verifiable, and the adjudication squarely
> inside GenLayer's strength: consensus on meaning.

## Why this needs GenLayer

The value is *trustless interpretation of visual web evidence*, which no single
party can provide:

- A **single AI** is just one opinion — dismissible in a dispute.
- A **centralized screenshot service** only moves the trust to another company.
- **Oracles** transport deterministic numbers; they cannot render a page, read a
  screenshot, or interpret a claim.

GenLayer is the only stack that combines, at the protocol level:

| Layer | Primitive |
|---|---|
| Web rendering + screenshot | `gl.nondet.web.render(url, mode="screenshot")` |
| Vision analysis | `gl.nondet.exec_prompt(prompt, response_format="json", image=…)` |
| Consensus on meaning | `gl.vm.run_nondet_unsafe(leader_fn, validator_fn)` + appeals + on-chain finality |

## Live on Testnet Bradbury

**Contract:** [`0x224db61d93bfbed04e96c2079830437e99ff7482`](https://explorer-bradbury.genlayer.com/address/0x224db61d93bfbed04e96c2079830437e99ff7482)

Real attestations produced by validator consensus over live screenshots:

| Page | Question | Result | Transaction |
|---|---|---|---|
| example.com | Shows the heading "Example Domain"? | ✅ Shown | [view](https://explorer-bradbury.genlayer.com/tx/0xfca4498a727cbd795c15c19920a18b8e31bd21c05d754252021973bb981cac27) |
| bitcoin.org | Describes Bitcoin as a decentralized peer-to-peer network? | ✅ Shown | [view](https://explorer-bradbury.genlayer.com/tx/0x1afb156719a2041bbcac253c918d60e2c9b03a2c849a1afbad5fa0ac18a23aba) |
| example.com | States a maximum supply of 21,000,000 tokens? | ❌ Not shown | [view](https://explorer-bradbury.genlayer.com/tx/0xae616ae8793502ef7b941788ddfce700339de8f1109f83cde3503af56b5e2fe3) |

## Tech stack

| Layer | Technology |
|---|---|
| Intelligent Contract | Python on GenVM (pinned runner) |
| Consensus | GenLayer Optimistic Democracy + Equivalence Principle |
| Frontend | React + TypeScript + Vite |
| Chain access | genlayer-js |
| Wallet | Privy (EIP-1193 → genlayer-js) |
| Network | GenLayer Testnet Bradbury (chain id 4221) |

## Repository layout

```
contracts/verifact.py     Intelligent Contract (attestation lifecycle + consensus)
tests/direct/             Fast direct-mode tests (pytest)
scripts/deploy.mjs        Deploy to Bradbury via genlayer-js
frontend/                 React + Vite dashboard
```

## Intelligent Contract

Write methods: `request_attestation` (payable), `update_fee`, `withdraw`.
View methods: `get_fee`, `get_owner`, `get_attestation_count`, `get_attestation`,
`get_attestations_by`, `get_recent`.

**Equivalence strategy.** Each validator independently re-renders and re-analyzes
the page, then agreement is decided on the stable fields: the `claim_present`
boolean must match exactly, the evidence-bearing fields (`screenshot_hash` and
`exact_text`) must match so every validator rests its verdict on the same capture
and supporting text, and confidence must not directly contradict the leader.
Caveats remain informational and excluded from consensus, so honest validators
agree despite wording differences in qualifications. Errors are classified
(`EXPECTED`, `EXTERNAL`, `TRANSIENT`, `LLM_ERROR`) so validators only agree on
deterministic failures.

**Independent auditability.** Each attestation is independently auditable:

- **Retrievable, integrity-bound capture.** The leader's screenshot bytes are
  stored on-chain as base64 (`screenshot_b64`) alongside the sha256
  `screenshot_hash`. Any auditor can decode the capture and re-hash it to
  confirm it matches the recorded hash — no external pinning service required.
- **Strict Boolean parsing.** `claim_present` is parsed strictly: real booleans
  and the textual spellings `true`/`false`/`yes`/`no`/`1`/`0` are accepted; any
  ambiguous value is rejected as an `LLM_ERROR` (naive `bool("false") == True`
  would otherwise flip a "not shown" verdict into "shown").
- **Evidence-bearing consensus.** Validators agree on `screenshot_hash` and
  `exact_text` as well as the verdict, so the on-chain result is bound to the
  evidence every validator saw.

Validated with the GenVM linter and covered by direct-mode tests for storage,
access control, fee enforcement, input validation, strict Boolean parsing, and
validator agreement (verdict and evidence).

```bash
genvm-lint check contracts/verifact.py
pytest tests/direct/ -v
```

## Deploy the contract

```bash
cp .env.example .env          # set ACCOUNT_PRIVATE_KEY (funded Bradbury account)
npm install
npm run deploy                # prints the deployed contract address
```

Fund the deploying account at the [Bradbury faucet](https://testnet-faucet.genlayer.foundation).
`FEE_WEI` (optional) sets the per-request fee; default `0` (free on testnet).

## Frontend

```bash
cd frontend
cp .env.example .env          # set VITE_PRIVY_APP_ID and VITE_CONTRACT_ADDRESS
npm install
npm run build                 # production build → dist/
```

### Deploy to Cloudflare Pages

| Setting | Value |
|---|---|
| Root directory | `frontend` |
| Build command | `npm run build` |
| Output directory | `dist` |
| Environment | `NODE_VERSION=20`, `VITE_PRIVY_APP_ID`, `VITE_CONTRACT_ADDRESS` |

`public/_headers` sets `no-store` for `index.html` and immutable caching for
hashed assets. Cloudflare runs `npm ci`, so keep `package-lock.json` in sync.

## Security

- Secrets live only in `.env` (git-ignored). Private keys are never logged,
  printed, or committed.
- The contract enforces owner-only `update_fee` and `withdraw`.
- Reads are rate-limit aware; web3 polyfills are bundled for the browser.

## License

MIT
