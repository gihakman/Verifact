"""
Direct-mode tests for the Verifact contract.

Covers constructor state, access control, fee enforcement, input validation,
the happy-path attestation flow (with mocked web render + LLM), and validator
consensus agreement/disagreement.

Run:  pytest tests/direct/ -v
"""

import json

CONTRACT = "contracts/verifact.py"
FEE = 1_000_000_000_000_000  # 0.001 GEN in wei

CLAIM_JSON = json.dumps(
    {
        "claim_present": True,
        "exact_text": "Maximum supply: 21,000,000 tokens",
        "confidence": "high",
        "caveats": "",
    }
)


def _mock_eval(direct_vm, llm_json=CLAIM_JSON):
    """Mock the page render and the vision-LLM response."""
    direct_vm.mock_web(r".*", {"status": 200, "body": "<html>tokenomics</html>"})
    direct_vm.mock_llm(r".*attestation agent.*", llm_json)


def _hex(addr) -> str:
    """Direct-mode fixtures provide 20-byte addresses; normalize to 0x-hex."""
    if isinstance(addr, (bytes, bytearray)):
        return "0x" + bytes(addr).hex()
    if hasattr(addr, "as_hex"):
        return addr.as_hex
    return str(addr)


# --------------------------------------------------------------- constructor
def test_initial_state(direct_vm, direct_deploy, direct_owner):
    c = direct_deploy(CONTRACT, FEE, sdk_version="v0.2.1")
    assert c.get_fee() == str(FEE)
    assert c.get_attestation_count() == "0"
    assert c.get_owner().lower() == _hex(direct_owner).lower()


# --------------------------------------------------------------- access control
def test_update_fee_owner_only(direct_vm, direct_deploy, direct_bob):
    c = direct_deploy(CONTRACT, FEE, sdk_version="v0.2.1")
    direct_vm.sender = direct_bob
    with direct_vm.expect_revert("Only owner"):
        c.update_fee(5)


def test_update_fee_by_owner(direct_vm, direct_deploy):
    c = direct_deploy(CONTRACT, FEE, sdk_version="v0.2.1")
    c.update_fee(42)
    assert c.get_fee() == "42"


def test_withdraw_owner_only(direct_vm, direct_deploy, direct_bob):
    c = direct_deploy(CONTRACT, FEE, sdk_version="v0.2.1")
    direct_vm.sender = direct_bob
    with direct_vm.expect_revert("Only owner"):
        c.withdraw(_hex(direct_bob))


# --------------------------------------------------------------- fee / inputs
def test_insufficient_fee_reverts(direct_vm, direct_deploy):
    c = direct_deploy(CONTRACT, FEE, sdk_version="v0.2.1")
    _mock_eval(direct_vm)
    direct_vm.value = FEE - 1
    with direct_vm.expect_revert("Insufficient fee"):
        c.request_attestation("https://example.com", "Does it show 21M supply?")


def test_bad_url_reverts(direct_vm, direct_deploy):
    c = direct_deploy(CONTRACT, FEE, sdk_version="v0.2.1")
    _mock_eval(direct_vm)
    direct_vm.value = FEE
    with direct_vm.expect_revert("http"):
        c.request_attestation("ftp://example.com", "q?")


def test_empty_question_reverts(direct_vm, direct_deploy):
    c = direct_deploy(CONTRACT, FEE, sdk_version="v0.2.1")
    _mock_eval(direct_vm)
    direct_vm.value = FEE
    with direct_vm.expect_revert("must not be empty"):
        c.request_attestation("https://example.com", "")


def test_unknown_attestation_reverts(direct_vm, direct_deploy):
    c = direct_deploy(CONTRACT, FEE, sdk_version="v0.2.1")
    with direct_vm.expect_revert("Unknown attestation"):
        c.get_attestation(999)


# --------------------------------------------------------------- happy path
def test_request_attestation_stores_record(direct_vm, direct_deploy, direct_alice):
    c = direct_deploy(CONTRACT, FEE, sdk_version="v0.2.1")
    _mock_eval(direct_vm)
    direct_vm.sender = direct_alice
    direct_vm.value = FEE

    aid = c.request_attestation("https://example.com/tokenomics", "Shows 21M supply?")
    assert str(aid) == "0"
    assert c.get_attestation_count() == "1"

    rec = c.get_attestation(0)
    assert rec["claim_present"] is True
    assert rec["confidence"] == "high"
    assert rec["url"] == "https://example.com/tokenomics"
    assert rec["status"] == "final"
    assert rec["requester"].lower() == _hex(direct_alice).lower()
    # screenshot hash present (sha256 hex of the rendered bytes)
    assert len(rec["screenshot_hash"]) == 64
    # Retrievable, integrity-bound capture: the base64 bytes are stored
    # on-chain and must hash back to screenshot_hash. (In direct-test mode the
    # mocked screenshot image is empty bytes, so we verify the integrity
    # relationship rather than non-emptiness — on-chain renders real pages.)
    import base64 as _b64, hashlib as _hl
    assert "screenshot_b64" in rec
    assert (
        _hl.sha256(_b64.b64decode(rec["screenshot_b64"])).hexdigest()
        == rec["screenshot_hash"]
    )


def test_by_requester_and_recent(direct_vm, direct_deploy, direct_alice):
    c = direct_deploy(CONTRACT, FEE, sdk_version="v0.2.1")
    _mock_eval(direct_vm)
    direct_vm.sender = direct_alice
    direct_vm.value = FEE
    c.request_attestation("https://a.com", "q1?")
    c.request_attestation("https://b.com", "q2?")

    mine = c.get_attestations_by(_hex(direct_alice))
    assert len(mine["attestations"]) == 2

    recent = c.get_recent(1)
    assert recent["total"] == "2"
    assert len(recent["attestations"]) == 1
    # most-recent first (id 1)
    assert recent["attestations"][0]["id"] == "1"


# --------------------------------------------------------------- consensus
def test_validator_agrees_on_same_claim(direct_vm, direct_deploy, direct_alice):
    c = direct_deploy(CONTRACT, FEE, sdk_version="v0.2.1")
    _mock_eval(direct_vm)
    direct_vm.sender = direct_alice
    direct_vm.value = FEE
    c.request_attestation("https://example.com", "Shows 21M supply?")
    # Validator re-runs with the same mocks -> must agree.
    assert direct_vm.run_validator() is True


def test_validator_disagrees_on_flipped_claim(direct_vm, direct_deploy, direct_alice):
    c = direct_deploy(CONTRACT, FEE, sdk_version="v0.2.1")
    _mock_eval(direct_vm)
    direct_vm.sender = direct_alice
    direct_vm.value = FEE
    c.request_attestation("https://example.com", "Shows 21M supply?")

    # Validator now sees a page that does NOT show the claim -> disagree.
    direct_vm.clear_mocks()
    _mock_eval(
        direct_vm,
        llm_json=json.dumps(
            {"claim_present": False, "exact_text": "", "confidence": "high", "caveats": ""}
        ),
    )
    assert direct_vm.run_validator() is False


# --------------------------------------------------- strict boolean parsing
def test_string_false_is_not_shown(direct_vm, direct_deploy, direct_alice):
    """The LLM returning the STRING "false" must record claim_present=False,
    not True. Naive bool("false") == True would flip the verdict (the exact
    'strictly parse the Boolean' review point)."""
    c = direct_deploy(CONTRACT, FEE, sdk_version="v0.2.1")
    _mock_eval(
        direct_vm,
        llm_json=json.dumps(
            {"claim_present": "false", "exact_text": "", "confidence": "high", "caveats": ""}
        ),
    )
    direct_vm.sender = direct_alice
    direct_vm.value = FEE
    c.request_attestation("https://example.com", "Shows 21M supply?")
    rec = c.get_attestation(0)
    assert rec["claim_present"] is False


def test_non_boolean_claim_present_reverts(direct_vm, direct_deploy, direct_alice):
    """An ambiguous claim_present (e.g. "maybe") is rejected with an LLM error
    rather than silently coerced."""
    c = direct_deploy(CONTRACT, FEE, sdk_version="v0.2.1")
    _mock_eval(
        direct_vm,
        llm_json=json.dumps(
            {"claim_present": "maybe", "exact_text": "", "confidence": "high", "caveats": ""}
        ),
    )
    direct_vm.sender = direct_alice
    direct_vm.value = FEE
    with direct_vm.expect_revert("claim_present"):
        c.request_attestation("https://example.com", "Shows 21M supply?")


# ----------------------------------------------- validator evidence agreement
def test_validator_disagrees_on_different_exact_text(direct_vm, direct_deploy, direct_alice):
    """Validators must agree on evidence-bearing fields, not just the verdict.
    Same claim_present and same capture, but different supporting text
    (exact_text) -> disagreement, because the evidence the verdict rests on
    differs.

    (screenshot_hash cannot be varied in direct-test mode: the mocked
    screenshot image is always empty bytes, so every render yields the same
    hash. exact_text is LLM-derived and fully controllable via mocks, so it
    is the evidence field we exercise here.)
    """
    c = direct_deploy(CONTRACT, FEE, sdk_version="v0.2.1")
    _mock_eval(direct_vm)
    direct_vm.sender = direct_alice
    direct_vm.value = FEE
    c.request_attestation("https://example.com", "Shows 21M supply?")

    # Validator re-renders the same page (same web mock) but the LLM returns
    # DIFFERENT supporting text. Register ONLY this mock so the validator
    # cannot match the leader's earlier mock.
    direct_vm.clear_mocks()
    direct_vm.mock_web(r".*", {"status": 200, "body": "<html>tokenomics</html>"})
    direct_vm.mock_llm(
        r".*attestation agent.*",
        json.dumps(
            {"claim_present": True, "exact_text": "Total supply capped at 21 million",
             "confidence": "high", "caveats": ""}
        ),
    )
    assert direct_vm.run_validator() is False


def test_validator_agrees_when_evidence_matches(direct_vm, direct_deploy, direct_alice):
    """When verdict AND evidence-bearing fields (exact_text) all match, the
    validator agrees — confirms the new evidence check does not over-reject
    honest consensus."""
    c = direct_deploy(CONTRACT, FEE, sdk_version="v0.2.1")
    _mock_eval(direct_vm)
    direct_vm.sender = direct_alice
    direct_vm.value = FEE
    c.request_attestation("https://example.com", "Shows 21M supply?")
    # Validator sees the same page and same evidence -> agree.
    assert direct_vm.run_validator() is True
