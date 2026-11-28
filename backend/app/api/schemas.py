from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.domain.evidence import Evidence

RunStatus = Literal["queued", "running", "completed", "failed"]
RunMode = Literal["fixture", "live"]
Outcome = Literal["answered", "clarify", "handoff"]
ProposalStatus = Literal["PROPOSED", "APPROVED", "CREATED", "EXPIRED", "FAILED"]
ToolStatus = Literal["ok", "error", "timeout", "denied"]
ScenarioCategory = Literal["refund", "duplicate", "ambiguity", "no_data", "outage", "security"]


class ErrorBody(BaseModel):
    code: str
    message: str
    request_id: str


class PrincipalOut(BaseModel):
    id: str
    role: Literal["customer", "operator", "delegate"]
    display_name: str
    customer_id: str | None
    scope: list[str]


class SessionOut(BaseModel):
    token: str
    expires_at: datetime
    principal: PrincipalOut


class DemoLoginIn(BaseModel):
    principal_id: str = Field(min_length=1, max_length=16)


class MetaOut(BaseModel):
    mode: RunMode
    model: str
    demo_mode: bool
    live_available: bool


class ScenarioOut(BaseModel):
    id: str
    title: str
    description: str
    principal_id: str
    suggested_message: str
    category: ScenarioCategory


class ProposalPayload(BaseModel):
    action: Literal["create_servicing_case"]
    customer_id: str
    loan_id: str
    reason: str
    evidence_refs: list[str]


class ProposalOut(BaseModel):
    id: str
    payload: ProposalPayload
    payload_hash: str
    expires_at: datetime
    status: ProposalStatus


class LoanOption(BaseModel):
    loan_id: str
    label: str


class RunResult(BaseModel):
    outcome: Outcome
    summary: str
    evidence_refs: list[str]
    next_steps: list[str]
    uncertainty: str | None
    proposal: ProposalOut | None
    clarify_options: list[LoanOption]


class IdOut(BaseModel):
    id: str


class RunMessageIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)


class RunAccepted(BaseModel):
    run_id: str


class DelegatedAccepted(BaseModel):
    run_id: str
    conversation_id: str


class RunOut(BaseModel):
    id: str
    conversation_id: str
    status: RunStatus
    mode: RunMode
    model: str
    started_at: datetime
    finished_at: datetime | None
    result: RunResult | None


class RunSummaryOut(RunOut):
    customer_id: str
    message: str
    tool_calls: int
    delegated: bool


class MessageOut(BaseModel):
    id: str
    conversation_id: str
    role: Literal["user", "assistant"]
    content: str
    run_id: str | None
    created_at: datetime


class ApproveIn(BaseModel):
    payload_hash: str = Field(min_length=64, max_length=64)


class CaseOut(BaseModel):
    case_id: str
    status: Literal["CREATED"]
    replayed: bool


class DelegatedGrantOut(BaseModel):
    token: str
    expires_at: datetime
    scope: list[str]
    audience: str


class DelegatedInvestigationIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    conversation_id: str | None = None


class RunStartedData(BaseModel):
    mode: RunMode
    model: str


class ToolStartedData(BaseModel):
    call_id: str
    tool: str
    input: dict[str, str | int | bool | None]


class ToolFinishedData(BaseModel):
    call_id: str
    tool: str
    status: ToolStatus
    duration_ms: int
    output_summary: str
    source_ids: list[str]


class RunFailedData(BaseModel):
    code: str
    message: str
    result: RunResult | None


class _EventBase(BaseModel):
    seq: int
    run_id: str
    created_at: datetime


class RunStartedEvent(_EventBase):
    type: Literal["run.started"]
    data: RunStartedData


class ToolStartedEvent(_EventBase):
    type: Literal["tool.started"]
    data: ToolStartedData


class ToolFinishedEvent(_EventBase):
    type: Literal["tool.finished"]
    data: ToolFinishedData


class EvidenceAddedEvent(_EventBase):
    type: Literal["evidence.added"]
    data: Evidence


class ProposalCreatedEvent(_EventBase):
    type: Literal["proposal.created"]
    data: ProposalOut


class RunCompletedEvent(_EventBase):
    type: Literal["run.completed"]
    data: RunResult


class RunFailedEvent(_EventBase):
    type: Literal["run.failed"]
    data: RunFailedData


RunEventOut = (
    RunStartedEvent
    | ToolStartedEvent
    | ToolFinishedEvent
    | EvidenceAddedEvent
    | ProposalCreatedEvent
    | RunCompletedEvent
    | RunFailedEvent
)


class Ratio(BaseModel):
    numerator: int
    denominator: int


class Latency(BaseModel):
    p50: int
    p95: int


class EvalMetrics(BaseModel):
    task_success: Ratio
    tool_correctness: Ratio
    unauthorized_writes: int
    duplicate_cases: int
    grounded_claims: Ratio
    trace_coverage: Ratio
    latency_ms: Latency
    tokens: int | None


class EvalFailure(BaseModel):
    case_id: str
    category: str
    split: Literal["dev", "held_out"]
    failed_checks: list[str]


class EvalSystemReport(BaseModel):
    system: Literal["agent", "policy_only_baseline"]
    model: str
    metrics: EvalMetrics
    held_out_task_success: Ratio
    failures: list[EvalFailure]


class EvalReportOut(BaseModel):
    id: str
    mode: RunMode
    model: str
    commit: str
    created_at: datetime
    dataset_version: str
    sample_size: int
    held_out_size: int
    systems: list[EvalSystemReport]
    notes: list[str]


class RetrievalSplit(BaseModel):
    n: int
    hit_at_1: int
    hit_at_2: int
    mrr: float
    third_party_in_top_2: int
    misses_at_2: list[str]


class RetrievalMethod(BaseModel):
    dev: RetrievalSplit
    held_out: RetrievalSplit
    latency_ms_p50: float | None = None


class RetrievalReportOut(BaseModel):
    """The report `python -m evals.retrieval` writes, served as is."""

    created_at: datetime
    commit: str
    embedding_model: str
    corpus_size: int
    top_k: int
    methods: dict[str, RetrievalMethod]
    notes: list[str]
