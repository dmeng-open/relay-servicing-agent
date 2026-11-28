from pathlib import Path

from fastapi import APIRouter
from pydantic import TypeAdapter
from sqlalchemy import func, select

from app.api.errors import not_found
from app.api.routes_runs import event_out, run_out
from app.api.schemas import EvalReportOut, RetrievalReportOut, RunEventOut, RunSummaryOut
from app.db.base import session_scope
from app.db.models import EvalRun, Run, TraceEvent
from app.security.deps import OperatorPrincipal

router = APIRouter(prefix="/v1", tags=["operator"])

_events = TypeAdapter(list[RunEventOut])

# Written by `python -m evals.retrieval`. Read-only here: serving it does not touch policy search.
RETRIEVAL_REPORT = Path(__file__).resolve().parents[2] / "evals" / "reports" / "retrieval.json"


@router.get("/runs", response_model=list[RunSummaryOut])
def list_runs(principal: OperatorPrincipal, limit: int = 100) -> list[RunSummaryOut]:
    with session_scope() as s:
        runs = s.scalars(select(Run).order_by(Run.started_at.desc()).limit(min(max(limit, 1), 200))).all()
        counts = dict(
            s.execute(
                select(TraceEvent.run_id, func.count())
                .where(TraceEvent.run_id.in_([r.id for r in runs]), TraceEvent.type == "tool.started")
                .group_by(TraceEvent.run_id)
            )
            .tuples()
            .all()
        )
    return [
        RunSummaryOut(
            **run_out(r).model_dump(),
            customer_id=r.customer_id,
            message=r.message,
            tool_calls=counts.get(r.id, 0),
            delegated=r.delegated,
        )
        for r in runs
    ]


@router.get("/runs/{run_id}/trace", response_model=list[RunEventOut])
def run_trace(run_id: str, principal: OperatorPrincipal) -> list[RunEventOut]:
    with session_scope() as s:
        if s.get(Run, run_id) is None:
            raise not_found("Run")
        events = s.scalars(select(TraceEvent).where(TraceEvent.run_id == run_id).order_by(TraceEvent.seq)).all()
        return _events.validate_python([event_out(e) for e in events])


@router.get("/evaluations/latest", response_model=EvalReportOut | None)
def latest_evaluation(principal: OperatorPrincipal) -> EvalReportOut | None:
    with session_scope() as s:
        row = s.scalar(select(EvalRun).order_by(EvalRun.created_at.desc()).limit(1))
    return EvalReportOut.model_validate(row.metrics_json) if row else None


@router.get("/evaluations/retrieval", response_model=RetrievalReportOut | None)
def retrieval_evaluation(principal: OperatorPrincipal) -> RetrievalReportOut | None:
    if not RETRIEVAL_REPORT.is_file():
        return None
    return RetrievalReportOut.model_validate_json(RETRIEVAL_REPORT.read_text())
