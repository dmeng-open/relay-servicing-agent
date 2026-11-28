from typing import Annotated, Literal, TypedDict

from pydantic import BaseModel, Field

from app.domain.evidence import Evidence, FactValue

Intent = Literal["refund", "duplicate", "payment", "other"]
ToolName = Literal["list_loans", "get_loan", "list_payments", "get_refund", "get_schedule", "search_policy"]
ToolStatus = Literal["ok", "error", "timeout", "denied"]


class Classification(BaseModel):
    intent: Intent
    loan_hint: str | None = None


class ToolCall(BaseModel):
    tool: ToolName
    args: dict[str, str] = Field(default_factory=dict)


class ToolRecord(BaseModel):
    call_id: str
    tool: str
    args: dict[str, str]
    status: ToolStatus
    source_ids: list[str]
    detail: str


class Claim(BaseModel):
    """A fact the answer relies on, stated so code can check it against evidence."""

    source_id: str
    field: str
    value: FactValue


class CaseRequest(BaseModel):
    loan_id: str
    reason: str = Field(max_length=200)


class Draft(BaseModel):
    outcome: Literal["answered", "handoff"]
    summary: str = Field(max_length=1200)
    evidence_refs: list[str]
    claims: list[Claim]
    next_steps: list[Annotated[str, Field(max_length=300)]] = Field(max_length=4)
    uncertainty: str | None = Field(max_length=400)
    propose_case: CaseRequest | None


class Validation(BaseModel):
    passed: bool
    failures: list[str]
    claims_total: int
    claims_supported: int


class LoanChoice(BaseModel):
    loan_id: str
    label: str


class AgentState(TypedDict, total=False):
    message: str
    history: list[dict[str, str]]
    classification: Classification
    loans: list[Evidence]
    loan_id: str | None
    clarify: list[LoanChoice]
    evidence: list[Evidence]
    tool_log: list[ToolRecord]
    pending_calls: list[ToolCall]
    plan_done: bool
    model_rounds: int
    draft: Draft
    validation: Validation
    stop_reason: str | None
