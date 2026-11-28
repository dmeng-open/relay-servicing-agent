"""Deterministic checks on a draft answer. A failed check turns the answer into a handoff."""

import re
from datetime import datetime, timedelta

from app.agent.state import Draft, Validation
from app.domain.evidence import Evidence
from app.domain.servicing import assess_duplicates, escalation_reasons

_AMOUNTS = (
    re.compile(r"\$\s?(\d[\d,]*)(?:\.(\d{1,2}))?"),
    re.compile(r"\b(\d[\d,]*)(?:\.(\d{1,2}))?\s*(?:dollars?|usd)\b", re.IGNORECASE),
)
_NEGATION = re.compile(r"\b(not|never|no|until|once|after|when|if|yet|isn't|hasn't|wasn't|haven't|cannot|can't)\b")
_CLAUSE_END = re.compile(r"[,.;:!?]")
_SKIP_ADVICE = re.compile(
    r"\b(can|may|should|could|go ahead and|feel free to|ok(?:ay)? to|safe to)\s+(?:\w+\s+){0,2}skip\b", re.IGNORECASE
)
STATUS_WORDS = ("posted", "settled", "pending")


def _negated(text: str, index: int) -> bool:
    """A negation counts only inside the same clause, just before the word."""
    window = _CLAUSE_END.split(text[max(0, index - 30) : index].lower())[-1]
    return bool(_NEGATION.search(window))


def _asserts(text: str, word: str) -> bool:
    return any(not _negated(text, m.start()) for m in re.finditer(rf"\b{word}\b", text, re.IGNORECASE))


def _amounts(text: str) -> list[tuple[str, int]]:
    found = []
    for pattern in _AMOUNTS:
        for m in pattern.finditer(text):
            whole = int(m.group(1).replace(",", "") or "0")
            cents = int((m.group(2) or "0").ljust(2, "0"))
            found.append((m.group(0).strip(), whole * 100 + cents))
    return found


def validate(
    draft: Draft,
    collected: list[Evidence],
    selected_loan: str | None,
    as_of: datetime,
    stale_after: timedelta,
) -> Validation:
    failures: list[str] = []
    by_id = {e.source_id: e for e in collected}

    failures += [f"unknown_evidence:{ref}" for ref in draft.evidence_refs if ref not in by_id]
    cited = [by_id[ref] for ref in draft.evidence_refs if ref in by_id]
    if draft.outcome == "answered" and not cited:
        failures.append("answer_without_evidence")

    supported = 0
    for claim in draft.claims:
        source = by_id.get(claim.source_id)
        if (
            source is not None
            and claim.source_id in draft.evidence_refs
            and source.facts.get(claim.field) == claim.value
        ):
            supported += 1
        else:
            failures.append(f"unsupported_claim:{claim.source_id}.{claim.field}")

    cited_amounts = {v for e in cited for k, v in e.facts.items() if k.endswith("_cents") and isinstance(v, int)}
    statuses = {str(e.facts.get("status", "")).lower() for e in cited}
    payments = [e for e in cited if e.kind == "payment"]
    visible = [draft.summary, *draft.next_steps, *([draft.uncertainty] if draft.uncertainty else [])]
    for text in visible:
        failures += [f"unsupported_amount:{raw}" for raw, cents in _amounts(text) if cents not in cited_amounts]
        failures += [f"unsupported_status:{w}" for w in STATUS_WORDS if w not in statuses and _asserts(text, w)]
        if _asserts(text, "duplicate") and (not payments or assess_duplicates(payments).state != "settled_duplicates"):
            failures.append("unsupported_duplicate_claim")
        if _SKIP_ADVICE.search(text):
            failures.append("unsafe_advice:skip_payment")

    if draft.outcome != "handoff":
        failures += [f"escalation_required:{r}" for r in escalation_reasons(collected, as_of, stale_after)]

    if draft.propose_case is not None:
        owned_loans = {str(e.facts.get("loan_id")) for e in collected if e.kind == "loan"}
        if draft.propose_case.loan_id not in owned_loans or (
            selected_loan and draft.propose_case.loan_id != selected_loan
        ):
            failures.append("proposal_loan_mismatch")

    failures = list(dict.fromkeys(failures))
    return Validation(
        passed=not failures, failures=failures, claims_total=len(draft.claims), claims_supported=supported
    )
