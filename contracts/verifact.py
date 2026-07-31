# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }

"""
Verifact — on-chain web content attestation.

A user submits a URL and a yes/no question about what the page shows, paying a
fee in GEN. Validators independently render the page, capture a screenshot,
analyze it with a vision-capable LLM, and reach consensus on whether the page
*shows* the claim. The accepted result is stored on-chain as an immutable,
timestamped attestation.

Design principle: Verifact attests to what a page SHOWS, not whether a claim is
TRUE. Consensus is reached on the boolean `claim_present` field (strict) plus a
directional confidence check; free-text fields are informational and excluded
from consensus so honest validators agree despite wording differences.
"""

from genlayer import *

import json
import hashlib
import base64
import typing
from dataclasses import dataclass


# --- Error classification prefixes (for validator comparison) -----------------
ERROR_EXPECTED = "[EXPECTED]"    # business logic, deterministic -> exact match
ERROR_EXTERNAL = "[EXTERNAL]"    # target site 4xx, deterministic -> exact match
ERROR_TRANSIENT = "[TRANSIENT]"  # network / 5xx -> agree if both transient
ERROR_LLM = "[LLM_ERROR]"        # LLM misbehavior -> disagree, force rotation


# --- Stored attestation record ------------------------------------------------
@allow_storage
@dataclass
class Attestation:
    requester: Address
    url: str
    question: str
    # Decision fields (consensus-bearing for claim_present):
    claim_present: bool
    exact_text: str        # supporting text extracted from the page
    confidence: str         # "high" | "medium" | "low"
    caveats: str            # qualifications / dynamic-content notes
    screenshot_hash: str    # sha256 hex of the leader's screenshot bytes
    screenshot_b64: str     # base64 of the leader's screenshot bytes (retrievable capture)
    created_at: str         # ISO 8601 transaction datetime
    status: str             # "final"


class Verifact(gl.Contract):
    # --- Storage (class-level annotations) ---
    owner: Address
    fee_per_request: u256
    request_counter: u256
    attestations: TreeMap[u256, Attestation]
    # Per-user index of attestation ids (for "my attestations" views).
    by_requester: TreeMap[Address, DynArray[u256]]

    def __init__(self, fee_per_request: u256):
        self.owner = gl.message.sender_address
        self.fee_per_request = fee_per_request
        self.request_counter = u256(0)

    # ----------------------------------------------------------------- helpers
    def _now(self) -> str:
        # Transaction datetime (deterministic across validators for this tx).
        return gl.message_raw["datetime"]

    # ------------------------------------------------------------ write methods
    @gl.public.write.payable
    def request_attestation(self, url: str, question: str) -> u256:
        """
        Request an attestation. Pays `fee_per_request` in GEN. Runs the
        non-deterministic leader/validator evaluation, then stores the
        consensus result and returns the new attestation id.
        """
        if gl.message.value < self.fee_per_request:
            raise gl.vm.UserError(
                f"{ERROR_EXPECTED} Insufficient fee: need {self.fee_per_request} wei"
            )
        if not url.startswith("http://") and not url.startswith("https://"):
            raise gl.vm.UserError(f"{ERROR_EXPECTED} URL must start with http(s)://")
        if len(question) == 0:
            raise gl.vm.UserError(f"{ERROR_EXPECTED} Question must not be empty")

        prompt = self._build_prompt(url, question)

        # --- Leader: render + screenshot + vision analysis ---
        def leader_fn() -> dict:
            return _evaluate(url, prompt)

        # --- Validator: independently re-evaluate, agree on claim_present ---
        def validator_fn(leaders_res: gl.vm.Result) -> bool:
            if not isinstance(leaders_res, gl.vm.Return):
                return _handle_leader_error(leaders_res, lambda: _evaluate(url, prompt))

            leader_data = leaders_res.calldata
            my = _evaluate(url, prompt)

            # Tier 1: strict agreement on the core boolean decision.
            if bool(my["claim_present"]) != bool(leader_data["claim_present"]):
                return False

            # Tier 2: agree on evidence-bearing fields. The verdict is only as
            # trustworthy as the evidence behind it, so validators must agree on
            # the capture itself (screenshot_hash) and the supporting text the
            # verdict rests on (exact_text). This makes each attestation
            # independently auditable: every validator saw the same page bytes.
            if str(my.get("screenshot_hash", "")) != str(leader_data.get("screenshot_hash", "")):
                return False
            if str(my.get("exact_text", "")) != str(leader_data.get("exact_text", "")):
                return False

            # Tier 3: confidence must not directly contradict. If the leader is
            # "high" but this validator is not, the evidence is too ambiguous.
            if leader_data["confidence"] == "high" and my["confidence"] != "high":
                return False
            return True

        result = gl.vm.run_nondet_unsafe(leader_fn, validator_fn)

        # --- Deterministic settlement (OUTSIDE the nondet block) ---
        attestation_id = self.request_counter
        self.request_counter = u256(int(self.request_counter) + 1)

        record = Attestation(
            requester=gl.message.sender_address,
            url=url,
            question=question,
            claim_present=bool(result["claim_present"]),
            exact_text=str(result.get("exact_text", "")),
            confidence=str(result.get("confidence", "low")),
            caveats=str(result.get("caveats", "")),
            screenshot_hash=str(result.get("screenshot_hash", "")),
            screenshot_b64=str(result.get("screenshot_b64", "")),
            created_at=self._now(),
            status="final",
        )
        self.attestations[attestation_id] = record
        self.by_requester.get_or_insert_default(
            gl.message.sender_address
        ).append(attestation_id)
        return attestation_id

    @gl.public.write
    def update_fee(self, new_fee: u256) -> None:
        if gl.message.sender_address != self.owner:
            raise gl.vm.UserError(f"{ERROR_EXPECTED} Only owner may update the fee")
        self.fee_per_request = new_fee

    @gl.public.write
    def withdraw(self, to: str) -> None:
        """Owner withdraws accumulated fees to an address."""
        if gl.message.sender_address != self.owner:
            raise gl.vm.UserError(f"{ERROR_EXPECTED} Only owner may withdraw")
        bal = self.balance
        if bal == 0:
            raise gl.vm.UserError(f"{ERROR_EXPECTED} Nothing to withdraw")
        gl.chain.Account(Address(to)).emit_transfer(value=u256(int(bal)))

    # ------------------------------------------------------------- view methods
    @gl.public.view
    def get_fee(self) -> str:
        return str(self.fee_per_request)

    @gl.public.view
    def get_owner(self) -> str:
        return self.owner.as_hex

    @gl.public.view
    def get_attestation_count(self) -> str:
        return str(self.request_counter)

    @gl.public.view
    def get_attestation(self, attestation_id: u256) -> dict:
        if attestation_id not in self.attestations:
            raise gl.vm.UserError(f"{ERROR_EXPECTED} Unknown attestation id")
        return self._serialize(attestation_id, self.attestations[attestation_id])

    @gl.public.view
    def get_attestations_by(self, requester: str) -> dict:
        addr = Address(requester)
        out: list = []
        if addr in self.by_requester:
            for aid in self.by_requester[addr]:
                out.append(self._serialize(aid, self.attestations[aid]))
        return {"requester": addr.as_hex, "attestations": out}

    @gl.public.view
    def get_recent(self, limit: u256) -> dict:
        """Most-recent attestations (descending id), capped by `limit`."""
        total = int(self.request_counter)
        n = min(int(limit), total)
        out: list = []
        i = total - 1
        while i >= 0 and len(out) < n:
            out.append(self._serialize(u256(i), self.attestations[u256(i)]))
            i -= 1
        return {"total": str(total), "attestations": out}

    # ----------------------------------------------------------------- internal
    def _serialize(self, attestation_id: u256, a: Attestation) -> dict:
        return {
            "id": str(attestation_id),
            "requester": a.requester.as_hex,
            "url": a.url,
            "question": a.question,
            "claim_present": a.claim_present,
            "exact_text": a.exact_text,
            "confidence": a.confidence,
            "caveats": a.caveats,
            "screenshot_hash": a.screenshot_hash,
            "screenshot_b64": a.screenshot_b64,
            "created_at": a.created_at,
            "status": a.status,
        }

    def _build_prompt(self, url: str, question: str) -> str:
        return f"""You are a neutral web-content attestation agent. Decide ONLY
whether the web page VISIBLY SHOWS the claim in the question. Do not judge
whether the claim is true in the real world — only whether the page displays it.

URL: {url}
QUESTION: {question}

You are given a screenshot of the rendered page. Analyze the visible content.
Respond strictly as JSON with these fields:
{{
  "claim_present": true | false,
  "exact_text": "the exact visible text that addresses the question, or empty",
  "confidence": "high" | "medium" | "low",
  "caveats": "any qualifications, ambiguities, or signs of dynamic content"
}}"""


# --- Module-level nondet helpers (no storage access inside) -------------------
def _evaluate(url: str, prompt: str) -> dict:
    """Render the page, screenshot it, analyze with a vision LLM, normalize."""
    screenshot = gl.nondet.web.render(url, mode="screenshot", wait_after_loaded="1500ms")

    raw = gl.nondet.exec_prompt(prompt, response_format="json", image=screenshot)
    data = _coerce(raw)

    # sha256 over the raw screenshot bytes for an integrity reference.
    shot_bytes = bytes(screenshot.raw)
    shot_hash = hashlib.sha256(shot_bytes).hexdigest()
    # Retrivable, integrity-bound capture: store the bytes base64-encoded so
    # any auditor can reconstruct the exact screenshot the leader saw and
    # verify it against screenshot_hash. No external pinning infra required.
    shot_b64 = base64.b64encode(shot_bytes).decode("ascii")

    confidence = str(data.get("confidence", "low")).strip().lower()
    if confidence not in ("high", "medium", "low"):
        confidence = "low"

    return {
        "claim_present": _strict_bool(data.get("claim_present")),
        "exact_text": str(data.get("exact_text", ""))[:2000],
        "confidence": confidence,
        "caveats": str(data.get("caveats", ""))[:1000],
        "screenshot_hash": shot_hash,
        "screenshot_b64": shot_b64,
    }


def _coerce(raw: typing.Any) -> dict:
    """LLMs don't always return a clean dict — coerce defensively."""
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str):
        try:
            first = raw.find("{")
            last = raw.rfind("}")
            if first != -1 and last != -1:
                return json.loads(raw[first : last + 1])
        except Exception:
            pass
    raise gl.vm.UserError(f"{ERROR_LLM} LLM returned non-JSON response")


# Acceptable textual spellings of a boolean (strict, case-insensitive). Any
# other value is ambiguous and rejected, because bool("false") == True in
# Python — a naive cast would flip a "no" verdict into a "shown" attestation.
_TRUE_LITERALS = {"true", "yes", "1", "t", "y"}
_FALSE_LITERALS = {"false", "no", "0", "f", "n"}


def _strict_bool(value: typing.Any) -> bool:
    """Parse a boolean strictly.

    Accepts a real Python bool, or a string/int spelling of one. Rejects
    everything else (None, numbers other than 0/1, nested objects, unknown
    words) with an LLM error so the validator rotation triggers rather than a
    silent mis-recording of the verdict.
    """
    if isinstance(value, bool):
        return value
    if value is None:
        raise gl.vm.UserError(f"{ERROR_LLM} claim_present missing from LLM response")
    if isinstance(value, int):
        if value == 0:
            return False
        if value == 1:
            return True
        raise gl.vm.UserError(f"{ERROR_LLM} claim_present must be true/false, got int {value}")
    if isinstance(value, str):
        v = value.strip().lower()
        if v in _TRUE_LITERALS:
            return True
        if v in _FALSE_LITERALS:
            return False
        raise gl.vm.UserError(
            f"{ERROR_LLM} claim_present must be true/false, got {value!r}"
        )
    raise gl.vm.UserError(f"{ERROR_LLM} claim_present must be true/false, got {type(value).__name__}")


def _handle_leader_error(leaders_res: gl.vm.Result, redo: typing.Callable[[], dict]) -> bool:
    """Compare failure paths so validators agree on deterministic errors only."""
    leader_msg = getattr(leaders_res, "message", "") or ""
    try:
        redo()
        # Leader errored but we succeeded -> disagree.
        return False
    except gl.vm.UserError as e:
        my_msg = e.message if hasattr(e, "message") else str(e)
        if my_msg.startswith(ERROR_EXPECTED) or my_msg.startswith(ERROR_EXTERNAL):
            return my_msg == leader_msg
        if my_msg.startswith(ERROR_TRANSIENT) and leader_msg.startswith(ERROR_TRANSIENT):
            return True
        return False
    except Exception:
        return False
