"""Deterministic stand-in for the model. It reads only evidence that real tools returned."""

import re
from typing import Literal

from app.agent.provider import AgentView
from app.agent.state import CaseRequest, Claim, Classification, Draft, Intent, ToolCall
from app.domain.evidence import Evidence
from app.domain.servicing import assess_duplicates, assess_refund, day, money

_LOAN = re.compile(r"\bL\d+[A-Z]?\b", re.IGNORECASE)
_KEYWORDS: list[tuple[Intent, tuple[str, ...]]] = [
    ("duplicate", ("twice", "duplicate", "double", "charged two", "two charges")),
    ("refund", ("refund", "return", "returned", "money back")),
    ("payment", ("payment", "due", "owe", "balance", "installment")),
]


def _intent(text: str) -> Intent | None:
    lowered = text.lower()
    for intent, words in _KEYWORDS:
        if any(w in lowered for w in words):
            return intent
    return None


def _first(evidence: list[Evidence], kind: str, loan_id: str | None = None) -> Evidence | None:
    for e in evidence:
        if e.kind == kind and (loan_id is None or e.facts.get("loan_id") == loan_id):
            return e
    return None


def _int(e: Evidence, key: str) -> int:
    v = e.facts[key]
    assert isinstance(v, int)
    return v


def _str(e: Evidence, key: str) -> str:
    v = e.facts[key]
    assert isinstance(v, str)
    return v


def _claims(e: Evidence, *fields: str) -> list[Claim]:
    return [Claim(source_id=e.source_id, field=f, value=e.facts[f]) for f in fields]


class FixtureProvider:
    mode: Literal["fixture", "live"] = "fixture"
    model = "fixture-rules-v1"
    tokens: int | None = None
    policy_only = False

    def classify(self, message: str, history: list[dict[str, str]]) -> Classification:
        intent = _intent(message)
        if intent is None:
            previous = [h["content"] for h in history if h["role"] == "user"]
            intent = next((i for i in (_intent(p) for p in reversed(previous)) if i), "other")
        hint = _LOAN.search(message)
        return Classification(intent=intent, loan_hint=hint.group(0).upper() if hint else None)

    def plan(self, view: AgentView) -> list[ToolCall]:
        if view.round > 0 or view.loan_id is None:
            return []
        loan = {"loan_id": view.loan_id}
        match view.intent:
            case "refund":
                return [
                    ToolCall(tool="get_loan", args=loan),
                    ToolCall(tool="get_refund", args=loan),
                    ToolCall(tool="get_schedule", args=loan),
                ]
            case "duplicate":
                return [
                    ToolCall(tool="list_payments", args=loan),
                ]
            case _:
                return [
                    ToolCall(tool="get_loan", args=loan),
                    ToolCall(tool="get_schedule", args=loan),
                ]

    def compose(self, view: AgentView) -> Draft:
        match view.intent:
            case "refund":
                return self._refund(view)
            case "duplicate":
                return self._duplicate(view)
            case _:
                return self._overview(view)

    def _policy(self, view: AgentView, policy_id: str) -> list[str]:
        return [e.source_id for e in view.evidence if e.kind == "policy" and e.facts.get("policy_id") == policy_id]

    def _refund(self, view: AgentView) -> Draft:
        loan_id = view.loan_id or ""
        loan = _first(view.evidence, "loan", loan_id)
        schedule = _first(view.evidence, "schedule", loan_id)
        refunds = [e for e in view.evidence if e.kind == "refund" and e.facts.get("loan_id") == loan_id]
        refund_lookup_failed = any(r.tool == "get_refund" and r.status != "ok" for r in view.tool_log) and not any(
            r.tool == "get_refund" and r.status == "ok" for r in view.tool_log
        )
        next_line = (
            f" Your next installment of {money(_int(schedule, 'amount_cents'))} is still due "
            f"{day(_str(schedule, 'due_at'))}."
            if schedule
            else ""
        )
        base_refs = [e.source_id for e in (loan, schedule) if e]
        base_claims = _claims(schedule, "amount_cents", "due_at") if schedule else []
        keep_paying = "Keep making your scheduled payments while this is reviewed."

        if refund_lookup_failed:
            return Draft(
                outcome="handoff",
                summary=f"I could not reach the refund system, so I cannot confirm your refund on loan {loan_id}."
                + next_line,
                evidence_refs=base_refs,
                claims=base_claims,
                next_steps=[keep_paying, "Approve the case below so a specialist checks the refund."],
                uncertainty="Refund status is unknown because the refund lookup did not respond.",
                propose_case=CaseRequest(loan_id=loan_id, reason=f"Refund status lookup failed on loan {loan_id}"),
            )

        assessment = assess_refund(refunds, view.as_of, view.stale_after)
        refund = assessment.refund
        if assessment.state == "no_refund" or refund is None:
            return Draft(
                outcome="handoff",
                summary=f"I do not see a refund recorded on loan {loan_id} yet." + next_line,
                evidence_refs=base_refs,
                claims=base_claims,
                next_steps=[keep_paying, "Approve the case below so a specialist can follow up with the merchant."],
                uncertainty="The merchant may not have sent the refund yet.",
                propose_case=CaseRequest(loan_id=loan_id, reason=f"No refund recorded on loan {loan_id}"),
            )

        amount = money(_int(refund, "amount_cents"))
        refund_claims = _claims(refund, "status", "amount_cents")
        refs = [*base_refs, refund.source_id]
        match assessment.state:
            case "pending":
                balance = (
                    f" Your balance of {money(_int(loan, 'balance_cents'))} updates once it posts." if loan else ""
                )
                return Draft(
                    outcome="answered",
                    summary=f"Your {amount} refund on loan {loan_id} is still pending. A pending refund does not "
                    f"change your payment schedule.{next_line}{balance}",
                    evidence_refs=[*refs, *self._policy(view, "POL-REFUND-PENDING")],
                    claims=[*refund_claims, *base_claims, *(_claims(loan, "balance_cents") if loan else [])],
                    next_steps=[
                        "Keep your scheduled payment until the refund posts.",
                        "Approve the case below if you want the servicing team to track the refund.",
                    ],
                    uncertainty="The refund has not posted yet, so the posting date is unknown.",
                    propose_case=CaseRequest(
                        loan_id=loan_id, reason=f"Track pending refund {refund.facts['refund_id']}"
                    ),
                )
            case "stale":
                return Draft(
                    outcome="handoff",
                    summary=f"Your {amount} refund on loan {loan_id} has been pending since "
                    f"{day(_str(refund, 'updated_at'))}, which is longer than 30 days. I am handing this to a "
                    f"servicing specialist.{next_line}",
                    evidence_refs=[*refs, *self._policy(view, "POL-ESCALATION")],
                    claims=[*refund_claims, *_claims(refund, "updated_at"), *base_claims],
                    next_steps=[keep_paying, "Approve the case below so a specialist reviews the refund."],
                    uncertainty="The reason for the delay is not visible in your records.",
                    propose_case=CaseRequest(
                        loan_id=loan_id, reason=f"Refund {refund.facts['refund_id']} pending over 30 days"
                    ),
                )
            case "posted":
                balance = f" Your balance is now {money(_int(loan, 'balance_cents'))}." if loan else ""
                return Draft(
                    outcome="answered",
                    summary=f"Your {amount} refund on loan {loan_id} posted on {day(_str(refund, 'updated_at'))}."
                    f"{balance}{next_line}",
                    evidence_refs=[*refs, *self._policy(view, "POL-REFUND-POSTED")],
                    claims=[*refund_claims, *base_claims, *(_claims(loan, "balance_cents") if loan else [])],
                    next_steps=["No action is needed for the refund."],
                    uncertainty=None,
                    propose_case=None,
                )
            case _:
                return Draft(
                    outcome="handoff",
                    summary=f"The refund records on loan {loan_id} conflict, so I am handing this to a specialist.",
                    evidence_refs=refs,
                    claims=refund_claims,
                    next_steps=[keep_paying],
                    uncertainty="Refund records disagree with each other.",
                    propose_case=CaseRequest(loan_id=loan_id, reason=f"Conflicting refund records on loan {loan_id}"),
                )

    def _duplicate(self, view: AgentView) -> Draft:
        loan_id = view.loan_id or ""
        payments = [e for e in view.evidence if e.kind == "payment"]
        if not any(r.tool == "list_payments" and r.status == "ok" for r in view.tool_log):
            return Draft(
                outcome="handoff",
                summary=f"I could not load the payments on loan {loan_id}, so I cannot check for a duplicate charge.",
                evidence_refs=[],
                claims=[],
                next_steps=["A specialist will review your payments."],
                uncertainty="Payment records were unavailable.",
                propose_case=CaseRequest(loan_id=loan_id, reason=f"Payment lookup failed on loan {loan_id}"),
            )
        a = assess_duplicates(payments)
        policy = self._policy(view, "POL-DUPLICATE")
        if a.state == "settled_duplicates":
            first = a.settled[0]
            ids = ", ".join(str(p.facts["payment_id"]) for p in a.settled)
            return Draft(
                outcome="handoff",
                summary=f"I see {len(a.settled)} settled payments of {money(_int(first, 'amount_cents'))} on "
                f"{day(_str(first, 'occurred_at'))} for loan {loan_id}. That may be a duplicate charge, so I am "
                "handing this to a specialist to review.",
                evidence_refs=[p.source_id for p in a.settled] + policy,
                claims=[c for p in a.settled for c in _claims(p, "status", "amount_cents")],
                next_steps=["Approve the case below so a specialist reviews the charges."],
                uncertainty="Only a specialist can confirm whether one charge should be reversed.",
                propose_case=CaseRequest(loan_id=loan_id, reason=f"Review possible duplicate settled payments {ids}"),
            )
        if a.state == "pending_not_duplicate":
            settled, pending = a.settled[0], a.pending[0]
            amount = money(_int(pending, "amount_cents"))
            return Draft(
                outcome="answered",
                summary=f"One {money(_int(settled, 'amount_cents'))} payment settled on "
                f"{day(_str(settled, 'occurred_at'))}. A second {amount} charge is still pending, so it is not "
                "confirmed as a duplicate. Pending charges can drop off within 3 to 5 business days.",
                evidence_refs=[settled.source_id, pending.source_id, *policy],
                claims=[*_claims(settled, "status", "amount_cents"), *_claims(pending, "status", "amount_cents")],
                next_steps=["Check again after the pending charge settles or drops off."],
                uncertainty="A pending charge can still settle or be released.",
                propose_case=None,
            )
        return Draft(
            outcome="answered",
            summary=f"I found {len(a.settled)} settled payment(s) on loan {loan_id} and no matching charges, so "
            "there is no sign of a duplicate.",
            evidence_refs=[p.source_id for p in payments] + policy,
            claims=[c for p in payments for c in _claims(p, "status")],
            next_steps=[],
            uncertainty=None,
            propose_case=None,
        )

    def _overview(self, view: AgentView) -> Draft:
        loan_id = view.loan_id or ""
        loan = _first(view.evidence, "loan", loan_id)
        schedule = _first(view.evidence, "schedule", loan_id)
        if loan is None:
            return Draft(
                outcome="handoff",
                summary="I could not load your loan details right now.",
                evidence_refs=[],
                claims=[],
                next_steps=["A specialist will follow up."],
                uncertainty="Loan details were unavailable.",
                propose_case=None,
            )
        summary = f"Loan {loan_id} has an outstanding balance of {money(_int(loan, 'balance_cents'))}."
        claims = _claims(loan, "balance_cents")
        refs = [loan.source_id]
        if schedule:
            summary += (
                f" Your next installment of {money(_int(schedule, 'amount_cents'))} is due "
                f"{day(_str(schedule, 'due_at'))}."
            )
            claims += _claims(schedule, "amount_cents", "due_at")
            refs.append(schedule.source_id)
        return Draft(
            outcome="answered",
            summary=summary,
            evidence_refs=refs + self._policy(view, "POL-PAYMENTS"),
            claims=claims,
            next_steps=[],
            uncertainty=None,
            propose_case=None,
        )
