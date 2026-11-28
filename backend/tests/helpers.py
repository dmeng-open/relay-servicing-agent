import time
from typing import Any

from fastapi.testclient import TestClient

from tests.conftest import login


def wait_run(client: TestClient, headers: dict[str, str], run_id: str, timeout_s: float = 20) -> dict[str, Any]:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        run = client.get(f"/v1/runs/{run_id}", headers=headers).json()
        if run["status"] in ("completed", "failed"):
            return dict(run)
        time.sleep(0.05)
    raise AssertionError(f"run {run_id} did not finish")


def ask(
    client: TestClient, principal: str, message: str, conversation_id: str | None = None
) -> tuple[dict[str, Any], list[dict[str, Any]], str]:
    headers = login(client, principal)
    if conversation_id is None:
        conversation_id = client.post("/v1/conversations", headers=headers).json()["id"]
    response = client.post(f"/v1/conversations/{conversation_id}/runs", headers=headers, json={"message": message})
    assert response.status_code == 202, response.text
    run = wait_run(client, headers, response.json()["run_id"])
    trace = client.get(f"/v1/runs/{run['id']}/trace", headers=login(client, "OP1")).json()
    return run, trace, conversation_id


def tools_called(trace: list[dict[str, Any]]) -> list[tuple[str, str]]:
    return [(e["data"]["tool"], e["data"]["status"]) for e in trace if e["type"] == "tool.finished"]
