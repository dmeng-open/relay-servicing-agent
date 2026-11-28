import asyncio
import json
import threading
import time
import uuid
from collections import deque
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from app.agent.runner import TERMINAL, RunInProgressError, RunService
from app.api.errors import AppError, conflict, forbidden, not_found
from app.api.schemas import (
    ApproveIn,
    CaseOut,
    IdOut,
    MessageOut,
    RunAccepted,
    RunMessageIn,
    RunOut,
    RunResult,
)
from app.db.base import session_scope
from app.db.models import Conversation, Message, Run, TraceEvent
from app.domain.approvals import ApprovalError, approve
from app.security.deps import AnyPrincipal, CustomerPrincipal
from app.security.tokens import Principal

router = APIRouter(prefix="/v1")

SSE_POLL_S = 0.25
SSE_MAX_S = 120.0
SSE_HEARTBEAT_S = 10.0


class RateLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def check(self, key: str, limit: int, window_s: float = 60.0) -> None:
        now = time.monotonic()
        with self._lock:
            hits = self._hits.setdefault(key, deque())
            while hits and now - hits[0] > window_s:
                hits.popleft()
            if len(hits) >= limit:
                raise AppError(429, "rate_limited", "Too many runs. Try again in a minute.")
            hits.append(now)


limiter = RateLimiter()


def service(request: Request) -> RunService:
    runs: RunService = request.app.state.runs
    return runs


def owned_conversation(conversation_id: str, principal: Principal) -> Conversation:
    with session_scope() as s:
        conv = s.get(Conversation, conversation_id)
    if conv is None or conv.customer_id != principal.customer_id:
        raise not_found("Conversation")
    return conv


def visible_run(run_id: str, principal: Principal) -> Run:
    with session_scope() as s:
        run = s.get(Run, run_id)
    if run is None:
        raise not_found("Run")
    if principal.role == "operator":
        return run
    if run.customer_id != principal.customer_id:
        raise not_found("Run")
    return run


def run_out(run: Run) -> RunOut:
    return RunOut(
        id=run.id,
        conversation_id=run.conversation_id,
        status=run.status,
        mode=run.mode,
        model=run.model,
        started_at=run.started_at,
        finished_at=run.finished_at,
        result=RunResult.model_validate(run.result_json) if run.result_json else None,
    )


def event_out(event: TraceEvent) -> dict[str, Any]:
    return {
        "seq": event.seq,
        "run_id": event.run_id,
        "created_at": event.created_at.isoformat(),
        "type": event.type,
        "data": event.payload_json,
    }


def start_run(request: Request, principal: Principal, conversation_id: str, message: str) -> str:
    assert principal.customer_id is not None
    limiter.check(principal.id, service(request).settings.runs_per_minute)
    runs = service(request)
    try:
        run_id = runs.create(
            conversation_id=conversation_id,
            customer_id=principal.customer_id,
            actor_id=principal.id,
            delegated=principal.role == "delegate",
            message=message,
        )
    except RunInProgressError as exc:
        raise conflict("run_in_progress", "A run is already in progress in this conversation") from exc
    runs.submit(run_id)
    return run_id


@router.post("/conversations", response_model=IdOut, status_code=201, tags=["conversations"])
def create_conversation(principal: CustomerPrincipal) -> IdOut:
    assert principal.customer_id is not None
    conv_id = str(uuid.uuid4())
    with session_scope() as s:
        s.add(Conversation(id=conv_id, customer_id=principal.customer_id))
    return IdOut(id=conv_id)


@router.get("/conversations/{conversation_id}/messages", response_model=list[MessageOut], tags=["conversations"])
def list_messages(conversation_id: str, principal: AnyPrincipal) -> list[MessageOut]:
    owned_conversation(conversation_id, principal)
    with session_scope() as s:
        rows = s.scalars(
            select(Message).where(Message.conversation_id == conversation_id).order_by(Message.created_at, Message.id)
        ).all()
    return [
        MessageOut(
            id=m.id,
            conversation_id=m.conversation_id,
            role=m.role,
            content=m.content,
            run_id=m.run_id,
            created_at=m.created_at,
        )
        for m in rows
    ]


@router.post("/conversations/{conversation_id}/runs", response_model=RunAccepted, status_code=202, tags=["runs"])
def create_run(conversation_id: str, body: RunMessageIn, request: Request, principal: CustomerPrincipal) -> RunAccepted:
    owned_conversation(conversation_id, principal)
    return RunAccepted(run_id=start_run(request, principal, conversation_id, body.message))


@router.get("/runs/{run_id}", response_model=RunOut, tags=["runs"])
def get_run(run_id: str, principal: AnyPrincipal) -> RunOut:
    return run_out(visible_run(run_id, principal))


@router.post("/runs/{run_id}/cancel", response_model=RunOut, tags=["runs"])
def cancel_run(run_id: str, principal: CustomerPrincipal) -> RunOut:
    run = visible_run(run_id, principal)
    if run.status not in TERMINAL:
        with session_scope() as s:
            target = s.get(Run, run_id)
            assert target is not None
            target.cancel_requested = True
    return run_out(visible_run(run_id, principal))


MAX_STREAMS_PER_PRINCIPAL = 5


class StreamSlots:
    """Caps concurrent SSE connections per principal so one caller cannot hold every connection."""

    def __init__(self, limit: int) -> None:
        self._limit = limit
        self._open: dict[str, int] = {}
        self._lock = threading.Lock()

    def acquire(self, key: str) -> None:
        with self._lock:
            if self._open.get(key, 0) >= self._limit:
                raise AppError(429, "rate_limited", "Too many open event streams")
            self._open[key] = self._open.get(key, 0) + 1

    def release(self, key: str) -> None:
        with self._lock:
            self._open[key] = max(0, self._open.get(key, 0) - 1)


stream_slots = StreamSlots(MAX_STREAMS_PER_PRINCIPAL)


def _poll(run_id: str, after: int) -> tuple[str | None, list[TraceEvent]]:
    """Status is read before events, so a terminal status always comes with its final event."""
    with session_scope() as s:
        status = s.scalar(select(Run.status).where(Run.id == run_id))
        events = s.scalars(
            select(TraceEvent).where(TraceEvent.run_id == run_id, TraceEvent.seq > after).order_by(TraceEvent.seq)
        ).all()
    return status, list(events)


@router.get("/runs/{run_id}/events", tags=["runs"], responses={200: {"content": {"text/event-stream": {}}}})
def run_events(run_id: str, request: Request, principal: AnyPrincipal) -> StreamingResponse:
    visible_run(run_id, principal)
    header = request.headers.get("last-event-id", "0")
    after = int(header) if header.isdigit() else 0
    stream_slots.acquire(principal.id)

    async def stream() -> AsyncIterator[str]:
        try:
            last, started, beat = after, time.monotonic(), time.monotonic()
            yield "retry: 1000\n\n"
            while time.monotonic() - started < SSE_MAX_S:
                status, events = await run_in_threadpool(_poll, run_id, last)
                for event in events:
                    last = event.seq
                    yield f"id: {event.seq}\nevent: {event.type}\ndata: {json.dumps(event_out(event))}\n\n"
                if status in TERMINAL:
                    return
                if time.monotonic() - beat > SSE_HEARTBEAT_S:
                    beat = time.monotonic()
                    yield ": keep-alive\n\n"
                await asyncio.sleep(SSE_POLL_S)
        finally:
            stream_slots.release(principal.id)

    return StreamingResponse(
        stream(), media_type="text/event-stream", headers={"cache-control": "no-cache", "x-accel-buffering": "no"}
    )


@router.post("/proposals/{proposal_id}/approve", response_model=CaseOut, tags=["approvals"])
def approve_proposal(proposal_id: str, body: ApproveIn, principal: AnyPrincipal) -> CaseOut:
    if principal.role != "customer" or not principal.can("approve"):
        raise forbidden("Only the customer can approve this action")
    failure: ApprovalError | None = None
    with session_scope() as s:
        try:
            result = approve(
                s,
                proposal_id=proposal_id,
                actor_id=principal.id,
                presented_hash=body.payload_hash,
                now=datetime.now(UTC),
            )
        except ApprovalError as exc:
            failure = exc
    if failure is not None:
        match failure.code:
            case "not_found":
                raise not_found("Proposal")
            case "payload_mismatch":
                raise conflict("payload_mismatch", "The approved payload does not match the proposal")
            case _:
                raise conflict("proposal_expired", "This proposal has expired. Ask again to get a new one.")
    return CaseOut(case_id=result.case_id, status="CREATED", replayed=result.replayed)
