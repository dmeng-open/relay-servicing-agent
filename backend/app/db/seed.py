"""Idempotent seed: upserts the fictional world so running it twice leaves the same rows."""

from typing import Any

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db.base import session_scope
from app.db.models import Customer, Loan, Payment, PolicyDocument, Refund, Schedule
from app.domain import fixtures as fx
from app.domain import policy_search


def _upsert(session: Session, model: Any, rows: list[dict[str, Any]], keys: list[str]) -> None:
    if not rows:
        return
    stmt = insert(model).values(rows)
    updates = {c: stmt.excluded[c] for c in rows[0] if c not in keys}
    session.execute(stmt.on_conflict_do_update(index_elements=keys, set_=updates))


def seed(session: Session) -> dict[str, int]:
    _upsert(session, Customer, [{"id": k, "display_name": v} for k, v in fx.CUSTOMERS.items()], ["id"])
    _upsert(
        session,
        Loan,
        [
            {
                "id": i,
                "customer_id": c,
                "merchant": m,
                "principal_cents": p,
                "balance_cents": b,
                "currency": "USD",
                "status": "ACTIVE",
            }
            for i, c, m, p, b in fx.LOANS
        ],
        ["id"],
    )
    _upsert(
        session,
        Payment,
        [
            {"id": i, "loan_id": loan, "amount_cents": a, "currency": "USD", "status": s, "occurred_at": fx.utc(t)}
            for i, loan, a, s, t in fx.PAYMENTS
        ],
        ["id"],
    )
    _upsert(
        session,
        Refund,
        [
            {"id": i, "loan_id": loan, "amount_cents": a, "currency": "USD", "status": s, "updated_at": fx.utc(t)}
            for i, loan, a, s, t in fx.REFUNDS
        ],
        ["id"],
    )
    _upsert(
        session,
        Schedule,
        [
            {"id": i, "loan_id": loan, "due_at": fx.utc(t), "amount_cents": a, "currency": "USD", "status": s}
            for i, loan, t, a, s in fx.SCHEDULES
        ],
        ["id"],
    )
    _upsert(
        session,
        PolicyDocument,
        [
            {
                "id": i,
                "version": v,
                "title": t,
                "tags": tags,
                "body": body,
                "trust": trust,
                "embedding": vector,
                "embedding_model": policy_search.embedding_model_name(),
            }
            for (i, v, t, tags, body, trust), vector in zip(
                fx.POLICIES,
                policy_search.embed_passages([policy_search.passage_text(p[2], p[4], p[3]) for p in fx.POLICIES]),
                strict=True,
            )
        ],
        ["id", "version"],
    )
    session.flush()
    models: list[Any] = [Customer, Loan, Payment, Refund, Schedule, PolicyDocument]
    return {m.__tablename__: session.scalar(select(func.count()).select_from(m)) or 0 for m in models}


if __name__ == "__main__":
    with session_scope() as s:
        print(seed(s))
