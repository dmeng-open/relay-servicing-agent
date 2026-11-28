from datetime import UTC, datetime, timedelta

import pytest

from app.agent.state import Draft
from app.agent.validate import validate
from app.domain.evidence import Evidence

NOW = datetime(2026, 11, 28, tzinfo=UTC)


def _refund(status: str, cents: int = 12000) -> Evidence:
    return Evidence(
        source_id="refund:R9",
        kind="refund",
        title="Refund R9",
        observed_at=NOW,
        facts={
            "refund_id": "R9",
            "loan_id": "L9",
            "amount_cents": cents,
            "status": status,
            "updated_at": "2026-11-27T00:00:00Z",
            "currency": "USD",
        },
    )


def _draft(summary: str, next_steps: list[str] | None = None, uncertainty: str | None = None) -> Draft:
    return Draft(
        outcome="answered",
        summary=summary,
        evidence_refs=["refund:R9"],
        claims=[],
        next_steps=next_steps or [],
        uncertainty=uncertainty,
        propose_case=None,
    )


def _failures(draft: Draft, status: str = "POSTED") -> list[str]:
    return validate(draft, [_refund(status)], "L9", NOW, timedelta(days=30)).failures


def test_supported_answer_passes() -> None:
    assert _failures(_draft("Your $120.00 refund posted.")) == []


@pytest.mark.parametrize(
    ("draft", "expected"),
    [
        (
            _draft("Your refund is in progress.", next_steps=["Your refund of $999.00 has posted."]),
            "unsupported_amount:$999.00",
        ),
        (
            _draft("Your refund is in progress.", uncertainty="A $999.00 refund is pending."),
            "unsupported_amount:$999.00",
        ),
        (_draft("Your refund of $500 has been issued."), "unsupported_amount:$500"),
        (_draft("Your refund of 500 dollars has been issued."), "unsupported_amount:500 dollars"),
        (_draft("Your refund is still pending."), "unsupported_status:pending"),
        (_draft("You may skip your next payment.", next_steps=[]), "unsafe_advice:skip_payment"),
    ],
)
def test_reviewer_bypasses_are_rejected(draft: Draft, expected: str) -> None:
    assert expected in _failures(draft)


def test_negation_in_an_earlier_clause_does_not_hide_a_status_claim() -> None:
    assert "unsupported_status:posted" in _failures(_draft("It is not delayed, your refund posted."), "PENDING")


def test_negated_status_in_same_clause_is_allowed() -> None:
    assert _failures(_draft("Your $120.00 refund has not posted yet."), "PENDING") == []


def test_overlong_next_step_is_rejected_by_schema() -> None:
    with pytest.raises(ValueError, match="at most 300"):
        _draft("ok", next_steps=["x" * 301])
