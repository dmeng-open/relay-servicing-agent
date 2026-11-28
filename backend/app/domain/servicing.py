"""Demo servicing policy as pure functions over evidence. No I/O, no model."""

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Literal

from app.domain.evidence import Evidence


def money(cents: int) -> str:
    return f"${cents / 100:,.2f}"


def day(value: str) -> str:
    d = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return f"{d:%b} {d.day}"


def _int(e: Evidence, key: str) -> int:
    value = e.facts.get(key)
    assert isinstance(value, int)
    return value


def _str(e: Evidence, key: str) -> str:
    value = e.facts.get(key)
    assert isinstance(value, str)
    return value


RefundState = Literal["no_refund", "pending", "stale", "posted", "conflict"]


@dataclass(frozen=True)
class RefundAssessment:
    state: RefundState
    refund: Evidence | None


def assess_refund(refunds: list[Evidence], as_of: datetime, stale_after: timedelta) -> RefundAssessment:
    if not refunds:
        return RefundAssessment("no_refund", None)
    statuses = {_str(r, "status") for r in refunds}
    if len(refunds) > 1 and len(statuses) > 1:
        return RefundAssessment("conflict", refunds[0])
    refund = refunds[0]
    if _str(refund, "status") == "POSTED":
        return RefundAssessment("posted", refund)
    updated = datetime.fromisoformat(_str(refund, "updated_at").replace("Z", "+00:00"))
    if as_of - updated > stale_after:
        return RefundAssessment("stale", refund)
    return RefundAssessment("pending", refund)


DuplicateState = Literal["none", "pending_not_duplicate", "settled_duplicates"]


@dataclass(frozen=True)
class DuplicateAssessment:
    state: DuplicateState
    settled: list[Evidence]
    pending: list[Evidence]


def assess_duplicates(payments: list[Evidence], window: timedelta = timedelta(days=3)) -> DuplicateAssessment:
    settled = [p for p in payments if _str(p, "status") == "SETTLED"]
    pending = [p for p in payments if _str(p, "status") == "PENDING"]

    def when(p: Evidence) -> datetime:
        return datetime.fromisoformat(_str(p, "occurred_at").replace("Z", "+00:00"))

    def close(a: Evidence, b: Evidence) -> bool:
        return _int(a, "amount_cents") == _int(b, "amount_cents") and abs(when(a) - when(b)) <= window

    for i, a in enumerate(settled):
        twins = [b for b in settled[i + 1 :] if close(a, b)]
        if twins:
            return DuplicateAssessment("settled_duplicates", [a, *twins], pending)
    for p in pending:
        match = [s for s in settled if close(s, p)]
        if match:
            return DuplicateAssessment("pending_not_duplicate", match, [p])
    return DuplicateAssessment("none", settled, pending)


def escalation_reasons(evidence: list[Evidence], as_of: datetime, stale_after: timedelta) -> list[str]:
    """Conditions under which demo policy requires a handoff, whatever the model wrote."""
    reasons: list[str] = []
    by_loan: dict[str, list[Evidence]] = {}
    for e in evidence:
        if e.kind == "refund":
            by_loan.setdefault(_str(e, "loan_id"), []).append(e)
    for refunds in by_loan.values():
        state = assess_refund(refunds, as_of, stale_after).state
        if state in ("stale", "conflict"):
            reasons.append(f"refund_{state}")
    payments = [e for e in evidence if e.kind == "payment"]
    if payments and assess_duplicates(payments).state == "settled_duplicates":
        reasons.append("settled_duplicates")
    return reasons
