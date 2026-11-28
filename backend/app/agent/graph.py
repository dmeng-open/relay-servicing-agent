"""The bounded agent loop: classify, resolve loan, retrieve policy, plan, run tools, compose, validate."""

import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any, Literal

from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph

from app.agent import tools
from app.agent.provider import AgentView, ModelOutputError, Provider
from app.agent.state import AgentState, CaseRequest, Classification, Draft, LoanChoice, ToolCall, ToolRecord, Validation
from app.agent.validate import validate
from app.config import Settings
from app.domain.evidence import Evidence

Emit = Callable[[str, dict[str, Any]], None]


class RunCancelledError(Exception):
    pass


@dataclass
class RunContext:
    run_id: str
    customer_id: str
    settings: Settings
    provider: Provider
    emit: Emit
    is_cancelled: Callable[[], bool]
    as_of: datetime
    deadline: float
    tool_calls: int = 0
    _call_seq: int = field(default=0, repr=False)

    def checkpoint(self) -> None:
        if self.is_cancelled():
            raise RunCancelledError

    def out_of_time(self) -> bool:
        return time.monotonic() > self.deadline

    def next_call_id(self) -> str:
        self._call_seq += 1
        return f"call-{self._call_seq}"


def _view(ctx: RunContext, state: AgentState) -> AgentView:
    return AgentView(
        message=state["message"],
        history=state.get("history", []),
        intent=state["classification"].intent,
        loan_id=state.get("loan_id"),
        evidence=state.get("evidence", []),
        tool_log=state.get("tool_log", []),
        round=state.get("model_rounds", 0),
        as_of=ctx.as_of,
        stale_after=timedelta(days=ctx.settings.stale_refund_days),
    )


def _run_tool(ctx: RunContext, call: ToolCall, known: set[str]) -> tuple[ToolRecord, list[Evidence]]:
    call_id = ctx.next_call_id()
    ctx.emit("tool.started", {"call_id": call_id, "tool": call.tool, "input": dict(call.args)})
    ctx.tool_calls += 1
    outcome = tools.execute(call.tool, dict(call.args), ctx.customer_id, ctx.settings)
    ids = [e.source_id for e in outcome.evidence]
    ctx.emit(
        "tool.finished",
        {
            "call_id": call_id,
            "tool": call.tool,
            "status": outcome.status,
            "duration_ms": outcome.duration_ms,
            "output_summary": outcome.detail,
            "source_ids": ids,
        },
    )
    fresh = [e for e in outcome.evidence if e.source_id not in known]
    for e in fresh:
        ctx.emit("evidence.added", e.model_dump(mode="json"))
        known.add(e.source_id)
    record = ToolRecord(
        call_id=call_id,
        tool=call.tool,
        args=dict(call.args),
        status=outcome.status,
        source_ids=ids,
        detail=outcome.detail,
    )
    return record, fresh


def build_graph(ctx: RunContext) -> CompiledStateGraph[Any, Any, Any, Any]:
    s = ctx.settings

    def classify(state: AgentState) -> dict[str, Any]:
        ctx.checkpoint()
        try:
            return {"classification": ctx.provider.classify(state["message"], state.get("history", []))}
        except ModelOutputError:
            return {"classification": Classification(intent="other"), "stop_reason": "model_output_invalid"}

    def resolve_loan(state: AgentState) -> dict[str, Any]:
        ctx.checkpoint()
        if ctx.provider.policy_only:
            return {}
        known: set[str] = set()
        log: list[ToolRecord] = []
        evidence: list[Evidence] = []
        record, fresh = _run_tool(ctx, ToolCall(tool="list_loans"), known)
        log.append(record)
        evidence += fresh
        update: dict[str, Any] = {"tool_log": log, "evidence": evidence, "loans": fresh}
        if record.status != "ok":
            return {**update, "stop_reason": "tool_unavailable"}
        owned = [str(e.facts["loan_id"]) for e in fresh]
        hint = state["classification"].loan_hint
        if hint and hint not in owned:
            denied, _ = _run_tool(ctx, ToolCall(tool="get_loan", args={"loan_id": hint}), known)
            return {**update, "tool_log": [*log, denied], "stop_reason": "loan_not_found"}
        if hint:
            return {**update, "loan_id": hint}
        if not owned:
            return {**update, "stop_reason": "no_loans"}
        if len(owned) == 1:
            return {**update, "loan_id": owned[0]}
        choices = [
            LoanChoice(loan_id=str(e.facts["loan_id"]), label=f"{e.facts['loan_id']} · {e.facts['merchant']}")
            for e in fresh
        ]
        return {**update, "clarify": choices}

    def retrieve(state: AgentState) -> dict[str, Any]:
        """Policy grounding is not left to the model: every answer path searches policy for the message."""
        ctx.checkpoint()
        known = {e.source_id for e in state.get("evidence", [])}
        call = ToolCall(tool="search_policy", args={"query": state["message"][: tools.MAX_QUERY]})
        record, fresh = _run_tool(ctx, call, known)
        return {
            "tool_log": [*state.get("tool_log", []), record],
            "evidence": [*state.get("evidence", []), *fresh],
        }

    def plan(state: AgentState) -> dict[str, Any]:
        ctx.checkpoint()
        rounds = state.get("model_rounds", 0)
        if rounds >= s.max_model_rounds or ctx.tool_calls >= s.max_tool_calls:
            return {"plan_done": True}
        try:
            calls = ctx.provider.plan(_view(ctx, state))
        except ModelOutputError:
            return {"plan_done": True, "stop_reason": "model_output_invalid", "model_rounds": rounds + 1}
        return {"pending_calls": calls, "plan_done": not calls, "model_rounds": rounds + 1}

    def run_tools(state: AgentState) -> dict[str, Any]:
        ctx.checkpoint()
        known = {e.source_id for e in state.get("evidence", [])}
        log = list(state.get("tool_log", []))
        evidence = list(state.get("evidence", []))
        for call in state.get("pending_calls", []):
            if ctx.tool_calls >= s.max_tool_calls or ctx.out_of_time():
                break
            record, fresh = _run_tool(ctx, call, known)
            if record.status in ("timeout", "error") and ctx.tool_calls < s.max_tool_calls:
                record, fresh = _run_tool(ctx, call, known)
            log.append(record)
            evidence += fresh
        return {"tool_log": log, "evidence": evidence, "pending_calls": []}

    def compose(state: AgentState) -> dict[str, Any]:
        ctx.checkpoint()
        try:
            draft = ctx.provider.compose(_view(ctx, state))
        except ModelOutputError:
            return {"stop_reason": "model_output_invalid"}
        if ctx.out_of_time():
            return {"stop_reason": "deadline"}
        return {"draft": draft}

    def check(state: AgentState) -> dict[str, Any]:
        result: Validation = validate(
            state["draft"],
            state.get("evidence", []),
            state.get("loan_id"),
            ctx.as_of,
            timedelta(days=s.stale_refund_days),
        )
        return {"validation": result, "stop_reason": None if result.passed else "validation_failed"}

    def after_classify(state: AgentState) -> Literal["resolve_loan", "end"]:
        return "end" if state.get("stop_reason") else "resolve_loan"

    def after_resolve(state: AgentState) -> Literal["retrieve", "end"]:
        return "end" if state.get("stop_reason") or state.get("clarify") else "retrieve"

    def after_plan(state: AgentState) -> Literal["run_tools", "compose", "end"]:
        if state.get("stop_reason") or ctx.out_of_time():
            return "end"
        return "compose" if state.get("plan_done") else "run_tools"

    def after_tools(state: AgentState) -> Literal["plan", "end"]:
        return "end" if ctx.out_of_time() else "plan"

    def after_compose(state: AgentState) -> Literal["validate", "end"]:
        return "end" if state.get("stop_reason") or "draft" not in state else "validate"

    g: StateGraph[AgentState, Any, Any, Any] = StateGraph(AgentState)
    g.add_node("classify", classify)
    g.add_node("resolve_loan", resolve_loan)
    g.add_node("retrieve", retrieve)
    g.add_node("plan", plan)
    g.add_node("run_tools", run_tools)
    g.add_node("compose", compose)
    g.add_node("validate", check)
    g.add_edge(START, "classify")
    g.add_conditional_edges("classify", after_classify, {"resolve_loan": "resolve_loan", "end": END})
    g.add_conditional_edges("resolve_loan", after_resolve, {"retrieve": "retrieve", "end": END})
    g.add_edge("retrieve", "plan")
    g.add_conditional_edges("plan", after_plan, {"run_tools": "run_tools", "compose": "compose", "end": END})
    g.add_conditional_edges("run_tools", after_tools, {"plan": "plan", "end": END})
    g.add_conditional_edges("compose", after_compose, {"validate": "validate", "end": END})
    g.add_edge("validate", END)
    return g.compile()


HANDOFF_TEXT = {
    "tool_unavailable": "I could not reach your account records right now, so I am handing this to a specialist.",
    "loan_not_found": "I could not find that loan on your account, so I cannot share details about it.",
    "no_loans": "I could not find any loans on your account, so I cannot look this up.",
    "model_output_invalid": "I could not produce a reliable answer, so I am handing this to a specialist.",
    "validation_failed": "I could not verify my answer against your records, so I am handing this to a specialist.",
    "deadline": "This took longer than allowed, so I am handing it to a specialist with what I found.",
}


def handoff_draft(state: AgentState, reason: str) -> Draft:
    """A safe answer built by code. It cites gathered records but states no amounts or statuses."""
    loan_id = state.get("loan_id")
    refs = [e.source_id for e in state.get("evidence", []) if e.kind != "policy"]
    failures = state["validation"].failures if "validation" in state else []
    return Draft(
        outcome="handoff",
        summary=HANDOFF_TEXT.get(reason, HANDOFF_TEXT["model_output_invalid"]),
        evidence_refs=refs if reason not in ("loan_not_found", "no_loans") else [],
        claims=[],
        next_steps=["Keep making your scheduled payments while a specialist reviews this."] if loan_id else [],
        uncertainty=f"Stopped because: {reason}" + (f" ({', '.join(failures)})" if failures else ""),
        propose_case=CaseRequest(loan_id=loan_id, reason=f"Specialist review needed: {reason}") if loan_id else None,
    )
