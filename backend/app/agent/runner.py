"""Run lifecycle: queued -> running -> completed | failed. Events are committed before any reader can see them."""

import logging
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from typing import Any, cast

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError

from app.agent.graph import RunCancelledError, RunContext, build_graph, handoff_draft
from app.agent.provider import Provider
from app.agent.provider_fixture import FixtureProvider
from app.agent.state import AgentState, Draft
from app.api.schemas import LoanOption, ProposalOut, ProposalPayload, RunResult
from app.config import Settings
from app.db.base import session_scope
from app.db.models import Message, Run, TraceEvent
from app.domain.approvals import create_proposal

log = logging.getLogger("relay.runs")

HISTORY_LIMIT = 6
TERMINAL = ("completed", "failed")


class RunInProgressError(Exception):
    pass


def make_provider(settings: Settings) -> Provider:
    if settings.model_provider == "openai":
        from app.agent.provider_openai import OpenAIProvider

        return OpenAIProvider(settings)
    return FixtureProvider()


def demo_clock(settings: Settings) -> datetime:
    """Demo data is dated around 2026-11-28. Judge staleness against that date so results do not drift."""
    if settings.demo_mode:
        return datetime(2026, 11, 28, 12, 0, tzinfo=UTC)
    return datetime.now(UTC)


class EventLog:
    def __init__(self, run_id: str) -> None:
        self.run_id = run_id
        self.seq = 0

    def emit(self, type_: str, data: dict[str, Any]) -> None:
        self.seq += 1
        with session_scope() as s:
            s.add(TraceEvent(run_id=self.run_id, seq=self.seq, type=type_, payload_json=data))


def _history(conversation_id: str, before_run: str) -> list[dict[str, str]]:
    with session_scope() as s:
        rows = s.scalars(
            select(Message)
            .where(Message.conversation_id == conversation_id, Message.run_id != before_run)
            .order_by(Message.created_at.desc())
            .limit(HISTORY_LIMIT)
        ).all()
    return [{"role": m.role, "content": m.content} for m in reversed(rows)]


def _is_cancelled(run_id: str) -> bool:
    with session_scope() as s:
        return bool(s.scalar(select(Run.cancel_requested).where(Run.id == run_id)))


class RunService:
    def __init__(self, settings: Settings, workers: int = 4) -> None:
        self.settings = settings
        self._pool = ThreadPoolExecutor(max_workers=workers, thread_name_prefix="relay-run")

    def create(self, *, conversation_id: str, customer_id: str, actor_id: str, delegated: bool, message: str) -> str:
        provider = make_provider(self.settings)
        run_id = str(uuid.uuid4())
        try:
            self._insert(run_id, conversation_id, customer_id, actor_id, delegated, message, provider)
        except IntegrityError as exc:
            raise RunInProgressError(conversation_id) from exc
        return run_id

    def _insert(
        self,
        run_id: str,
        conversation_id: str,
        customer_id: str,
        actor_id: str,
        delegated: bool,
        message: str,
        provider: Provider,
    ) -> None:
        with session_scope() as s:
            s.add(
                Run(
                    id=run_id,
                    conversation_id=conversation_id,
                    customer_id=customer_id,
                    actor_id=actor_id,
                    delegated=delegated,
                    message=message,
                    status="queued",
                    started_at=datetime.now(UTC),
                    mode=provider.mode,
                    model=provider.model,
                )
            )
            s.flush()
            s.add(
                Message(
                    id=str(uuid.uuid4()), conversation_id=conversation_id, role="user", content=message, run_id=run_id
                )
            )

    def submit(self, run_id: str) -> None:
        self._pool.submit(self.execute, run_id)

    def execute(self, run_id: str, provider: Provider | None = None) -> None:
        events = EventLog(run_id)
        provider = provider or make_provider(self.settings)
        with session_scope() as s:
            run = s.get(Run, run_id)
            if run is None or run.status != "queued":
                return
            run.status = "running"
            run.mode, run.model = provider.mode, provider.model
            conversation_id, customer_id, message = run.conversation_id, run.customer_id, run.message
        ctx = RunContext(
            run_id=run_id,
            customer_id=customer_id,
            settings=self.settings,
            provider=provider,
            emit=events.emit,
            is_cancelled=lambda: _is_cancelled(run_id),
            as_of=demo_clock(self.settings),
            deadline=time.monotonic() + self.settings.run_timeout_s,
        )
        failure: tuple[str, str]
        try:
            events.emit("run.started", {"mode": provider.mode, "model": provider.model})
            state = cast(
                AgentState,
                build_graph(ctx).invoke({"message": message, "history": _history(conversation_id, run_id)}),
            )
            result, validation = self._finish(run_id, customer_id, state, events)
            self._close(run_id, "completed", result, validation, provider.tokens, None, conversation_id)
            return
        except RunCancelledError:
            failure = ("cancelled", "Run cancelled by the customer")
        except Exception:
            log.exception("run %s failed", run_id)
            failure = ("internal_error", "The run failed unexpectedly. No changes were made to your account.")
        code, text = failure
        try:
            events.emit("run.failed", {"code": code, "message": text, "result": None})
        finally:
            self._close(run_id, "failed", None, None, provider.tokens, code, None)

    def _finish(
        self, run_id: str, customer_id: str, state: AgentState, events: EventLog
    ) -> tuple[RunResult, dict[str, Any] | None]:
        validation = state["validation"].model_dump() if "validation" in state else None
        if state.get("clarify"):
            result = RunResult(
                outcome="clarify",
                summary="You have more than one loan. Which one is this about?",
                evidence_refs=[e.source_id for e in state.get("loans", [])],
                next_steps=[],
                uncertainty=None,
                proposal=None,
                clarify_options=[LoanOption(loan_id=c.loan_id, label=c.label) for c in state["clarify"]],
            )
            events.emit("run.completed", result.model_dump(mode="json"))
            return result, validation
        reason = state.get("stop_reason")
        draft: Draft = state["draft"] if not reason and "draft" in state else handoff_draft(state, reason or "deadline")
        proposal_out = None
        if draft.propose_case is not None:
            with session_scope() as s:
                proposal = create_proposal(
                    s,
                    run_id=run_id,
                    customer_id=customer_id,
                    loan_id=draft.propose_case.loan_id,
                    reason=draft.propose_case.reason,
                    evidence_refs=draft.evidence_refs,
                    ttl=timedelta(seconds=self.settings.proposal_ttl_s),
                )
                proposal_out = ProposalOut(
                    id=proposal.id,
                    payload=ProposalPayload.model_validate(proposal.payload_json),
                    payload_hash=proposal.payload_hash,
                    expires_at=proposal.expires_at,
                    status="PROPOSED",
                )
            events.emit("proposal.created", proposal_out.model_dump(mode="json"))
        result = RunResult(
            outcome=draft.outcome,
            summary=draft.summary,
            evidence_refs=draft.evidence_refs,
            next_steps=draft.next_steps,
            uncertainty=draft.uncertainty,
            proposal=proposal_out,
            clarify_options=[],
        )
        events.emit("run.completed", result.model_dump(mode="json"))
        return result, validation

    def _close(
        self,
        run_id: str,
        status: str,
        result: RunResult | None,
        validation: dict[str, Any] | None,
        tokens: int | None,
        error_code: str | None,
        conversation_id: str | None,
    ) -> None:
        with session_scope() as s:
            s.execute(
                update(Run)
                .where(Run.id == run_id)
                .values(
                    status=status,
                    finished_at=datetime.now(UTC),
                    error_code=error_code,
                    tokens=tokens,
                    result_json=result.model_dump(mode="json") if result else None,
                    validation_json=validation,
                )
            )
            if result and conversation_id:
                s.add(
                    Message(
                        id=str(uuid.uuid4()),
                        conversation_id=conversation_id,
                        role="assistant",
                        content=result.summary,
                        run_id=run_id,
                    )
                )


def reconcile_interrupted() -> int:
    """Runs left queued or running by a crash or restart can never finish. Mark them failed, once."""
    with session_scope() as s:
        stuck = s.scalars(select(Run).where(Run.status.in_(("queued", "running")))).all()
        for run in stuck:
            last = s.scalar(select(TraceEvent.seq).where(TraceEvent.run_id == run.id).order_by(TraceEvent.seq.desc()))
            s.add(
                TraceEvent(
                    run_id=run.id,
                    seq=(last or 0) + 1,
                    type="run.failed",
                    payload_json={
                        "code": "interrupted",
                        "message": "The server restarted during this run.",
                        "result": None,
                    },
                )
            )
            run.status = "failed"
            run.error_code = "interrupted"
            run.finished_at = datetime.now(UTC)
        return len(stuck)
