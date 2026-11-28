import threading
import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.agent.provider import AgentView
from app.agent.provider_fixture import FixtureProvider
from app.agent.runner import RunInProgressError
from app.agent.state import Draft
from app.api.errors import AppError
from app.api.routes_runs import MAX_STREAMS_PER_PRINCIPAL, StreamSlots
from app.config import Settings
from tests.conftest import login
from tests.helpers import wait_run


def test_default_secret_refused_outside_demo_mode() -> None:
    with pytest.raises(ValueError, match="AUTH_SECRET must be set"):
        Settings(demo_mode=False)
    Settings(demo_mode=False, auth_secret=SecretStr("a-private-secret-that-is-long-enough-123"))


def test_paid_model_behind_open_demo_login_needs_explicit_opt_in() -> None:
    key = SecretStr("sk-test-not-real")
    with pytest.raises(ValueError, match="ALLOW_LIVE_DEMO"):
        Settings(model_provider="openai", openai_api_key=key, demo_mode=True)
    Settings(model_provider="openai", openai_api_key=key, demo_mode=True, allow_live_demo=True)


def test_only_one_active_run_per_conversation_under_concurrency(client: TestClient) -> None:
    runs = client.app.state.runs  # type: ignore[attr-defined]
    headers = login(client, "C8")
    conv = client.post("/v1/conversations", headers=headers).json()["id"]
    barrier = threading.Barrier(6)

    def create() -> str:
        barrier.wait()
        try:
            return runs.create(conversation_id=conv, customer_id="C8", actor_id="C8", delegated=False, message="hi")
        except RunInProgressError:
            return "conflict"

    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(lambda _: create(), range(6)))
    created = [r for r in results if r != "conflict"]
    assert len(created) == 1 and results.count("conflict") == 5
    runs.execute(created[0])
    assert wait_run(client, headers, created[0])["status"] == "completed"


class _SlowCompose(FixtureProvider):
    def compose(self, view: AgentView) -> Draft:
        time.sleep(0.6)
        return super().compose(view)


def test_answer_composed_after_deadline_is_not_accepted(client: TestClient) -> None:
    runs = client.app.state.runs  # type: ignore[attr-defined]
    headers = login(client, "C1")
    conv = client.post("/v1/conversations", headers=headers).json()["id"]
    run_id = runs.create(conversation_id=conv, customer_id="C1", actor_id="C1", delegated=False, message="refund?")
    original = runs.settings.run_timeout_s
    runs.settings.run_timeout_s = 0.5
    try:
        runs.execute(run_id, provider=_SlowCompose())
    finally:
        runs.settings.run_timeout_s = original
    result = wait_run(client, headers, run_id)["result"]
    assert result["outcome"] == "handoff"
    assert "deadline" in result["uncertainty"]


def test_stream_slots_cap_per_principal() -> None:
    slots = StreamSlots(MAX_STREAMS_PER_PRINCIPAL)
    for _ in range(MAX_STREAMS_PER_PRINCIPAL):
        slots.acquire("C1")
    with pytest.raises(AppError) as err:
        slots.acquire("C1")
    assert err.value.status == 429
    slots.acquire("C2")
    slots.release("C1")
    slots.acquire("C1")
