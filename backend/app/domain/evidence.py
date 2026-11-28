from datetime import datetime
from typing import Literal

from pydantic import BaseModel

EvidenceKind = Literal["loan", "payment", "refund", "schedule", "policy"]
FactValue = str | int | bool | None


class Evidence(BaseModel):
    """One authoritative record a tool read. Claims in an answer must cite these by source_id."""

    source_id: str
    kind: EvidenceKind
    title: str
    observed_at: datetime
    facts: dict[str, FactValue]
