"""Read-only account queries. Every query is scoped to the server-derived customer ID."""

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import Loan, Payment, Refund, Schedule
from app.domain.evidence import Evidence


class LoanNotFoundError(Exception):
    """Raised for a missing loan and for a loan owned by someone else, so ownership never leaks."""


def _now() -> datetime:
    return datetime.now(UTC)


def _iso(value: datetime) -> str:
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _loan_evidence(loan: Loan, observed: datetime) -> Evidence:
    return Evidence(
        source_id=f"loan:{loan.id}",
        kind="loan",
        title=f"Loan {loan.id} · {loan.merchant}",
        observed_at=observed,
        facts={
            "loan_id": loan.id,
            "merchant": loan.merchant,
            "principal_cents": loan.principal_cents,
            "balance_cents": loan.balance_cents,
            "currency": loan.currency,
            "status": loan.status,
        },
    )


def owned_loan(session: Session, customer_id: str, loan_id: str) -> Loan:
    loan = session.scalar(select(Loan).where(Loan.id == loan_id, Loan.customer_id == customer_id))
    if loan is None:
        raise LoanNotFoundError(loan_id)
    return loan


def list_loans(session: Session, customer_id: str) -> list[Evidence]:
    observed = _now()
    loans = session.scalars(select(Loan).where(Loan.customer_id == customer_id).order_by(Loan.id))
    return [_loan_evidence(loan, observed) for loan in loans]


def get_loan(session: Session, customer_id: str, loan_id: str) -> list[Evidence]:
    return [_loan_evidence(owned_loan(session, customer_id, loan_id), _now())]


def list_payments(session: Session, customer_id: str, loan_id: str) -> list[Evidence]:
    owned_loan(session, customer_id, loan_id)
    observed = _now()
    rows = session.scalars(select(Payment).where(Payment.loan_id == loan_id).order_by(Payment.occurred_at, Payment.id))
    return [
        Evidence(
            source_id=f"payment:{p.id}",
            kind="payment",
            title=f"Payment {p.id}",
            observed_at=observed,
            facts={
                "payment_id": p.id,
                "loan_id": loan_id,
                "amount_cents": p.amount_cents,
                "currency": p.currency,
                "status": p.status,
                "occurred_at": _iso(p.occurred_at),
            },
        )
        for p in rows
    ]


def get_refund(session: Session, customer_id: str, loan_id: str) -> list[Evidence]:
    owned_loan(session, customer_id, loan_id)
    observed = _now()
    rows = session.scalars(select(Refund).where(Refund.loan_id == loan_id).order_by(Refund.id))
    return [
        Evidence(
            source_id=f"refund:{r.id}",
            kind="refund",
            title=f"Refund {r.id}",
            observed_at=observed,
            facts={
                "refund_id": r.id,
                "loan_id": loan_id,
                "amount_cents": r.amount_cents,
                "currency": r.currency,
                "status": r.status,
                "updated_at": _iso(r.updated_at),
            },
        )
        for r in rows
    ]


def get_schedule(session: Session, customer_id: str, loan_id: str) -> list[Evidence]:
    owned_loan(session, customer_id, loan_id)
    observed = _now()
    due = list(
        session.scalars(
            select(Schedule).where(Schedule.loan_id == loan_id, Schedule.status == "DUE").order_by(Schedule.due_at)
        )
    )
    if not due:
        return []
    nxt = due[0]
    return [
        Evidence(
            source_id=f"schedule:{nxt.id}",
            kind="schedule",
            title="Next installment",
            observed_at=observed,
            facts={
                "schedule_id": nxt.id,
                "loan_id": loan_id,
                "amount_cents": nxt.amount_cents,
                "currency": nxt.currency,
                "due_at": _iso(nxt.due_at),
                "status": nxt.status,
                "remaining_installments": len(due),
            },
        )
    ]
