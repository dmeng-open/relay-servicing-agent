from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Literal, Protocol

from app.agent.state import Classification, Draft, Intent, ToolCall, ToolRecord
from app.domain.evidence import Evidence


class ModelOutputError(Exception):
    """The model returned something that does not parse into the expected structure."""


@dataclass(frozen=True)
class AgentView:
    """What a provider may see. Identity is absent on purpose: the server owns it."""

    message: str
    history: list[dict[str, str]]
    intent: Intent
    loan_id: str | None
    evidence: list[Evidence]
    tool_log: list[ToolRecord]
    round: int
    as_of: datetime
    stale_after: timedelta


class Provider(Protocol):
    mode: Literal["fixture", "live"]
    model: str
    tokens: int | None
    policy_only: bool

    def classify(self, message: str, history: list[dict[str, str]]) -> Classification: ...

    def plan(self, view: AgentView) -> list[ToolCall]: ...

    def compose(self, view: AgentView) -> Draft: ...
