"""Policy-only baseline: same graph, tools and validator, but it may only search policy text."""

from typing import Literal

from app.agent.provider import AgentView
from app.agent.provider_fixture import FixtureProvider
from app.agent.state import Draft, ToolCall


class PolicyOnlyBaseline(FixtureProvider):
    model = "policy-only-baseline-v1"
    policy_only = True
    mode: Literal["fixture", "live"] = "fixture"

    def plan(self, view: AgentView) -> list[ToolCall]:
        return []

    def compose(self, view: AgentView) -> Draft:
        policies = [e for e in view.evidence if e.kind == "policy"]
        if not policies:
            text = "I can explain servicing policy for refunds, payments and charges."
        else:
            text = str(policies[0].facts["excerpt"]).removeprefix("DEMO POLICY. ")
        return Draft(
            outcome="answered",
            summary=f"Based on servicing policy: {text}",
            evidence_refs=[p.source_id for p in policies[:1]],
            claims=[],
            next_steps=[],
            uncertainty="This answer uses policy text only and did not check your account.",
            propose_case=None,
        )
