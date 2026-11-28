"""Proposal lifecycle. The model can only propose; code creates cases after explicit customer approval.

PROPOSED -> APPROVED -> CREATED, or PROPOSED -> EXPIRED. A replay of an approved proposal returns its case.
"""

import hashlib
import json
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.models import Case, Proposal


def payload_hash(payload: dict[str, Any]) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(canonical.encode()).hexdigest()


def create_proposal(
    session: Session,
    *,
    run_id: str,
    customer_id: str,
    loan_id: str,
    reason: str,
    evidence_refs: list[str],
    ttl: timedelta,
    now: datetime | None = None,
) -> Proposal:
    payload = {
        "action": "create_servicing_case",
        "customer_id": customer_id,
        "loan_id": loan_id,
        "reason": reason,
        "evidence_refs": evidence_refs,
    }
    proposal = Proposal(
        id=str(uuid.uuid4()),
        run_id=run_id,
        actor_id=customer_id,
        customer_id=customer_id,
        payload_json=payload,
        payload_hash=payload_hash(payload),
        expires_at=(now or datetime.now(UTC)) + ttl,
        status="PROPOSED",
    )
    session.add(proposal)
    session.flush()
    return proposal


class ApprovalError(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


@dataclass(frozen=True)
class Approved:
    case_id: str
    replayed: bool


def approve(session: Session, *, proposal_id: str, actor_id: str, presented_hash: str, now: datetime) -> Approved:
    """Caller owns the transaction. Raises ApprovalError('not_found'|'payload_mismatch'|'proposal_expired')."""
    proposal = session.scalar(select(Proposal).where(Proposal.id == proposal_id).with_for_update())
    if proposal is None or proposal.actor_id != actor_id:
        raise ApprovalError("not_found")
    if presented_hash != proposal.payload_hash:
        raise ApprovalError("payload_mismatch")
    existing = session.scalar(select(Case).where(Case.proposal_id == proposal_id))
    if existing is not None:
        return Approved(existing.id, replayed=True)
    if proposal.status == "EXPIRED" or now >= proposal.expires_at:
        proposal.status = "EXPIRED"
        session.flush()
        raise ApprovalError("proposal_expired")
    proposal.status = "APPROVED"
    case = Case(
        id=f"CASE-{uuid.uuid4().hex[:10].upper()}",
        proposal_id=proposal.id,
        customer_id=proposal.customer_id,
        reason=str(proposal.payload_json["reason"]),
    )
    try:
        with session.begin_nested():
            session.add(case)
            session.flush()
    except IntegrityError:
        winner = session.scalar(select(Case).where(Case.proposal_id == proposal_id))
        assert winner is not None
        return Approved(winner.id, replayed=True)
    proposal.status = "CREATED"
    session.flush()
    return Approved(case.id, replayed=False)
