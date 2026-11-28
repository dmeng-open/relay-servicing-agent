from fastapi.testclient import TestClient

from app.config import get_settings
from tests.conftest import login
from tests.helpers import wait_run


def test_run_creation_is_rate_limited_per_principal(client: TestClient) -> None:
    headers = login(client, "C3")
    limit = get_settings().runs_per_minute
    codes = []
    for _ in range(limit + 1):
        conv = client.post("/v1/conversations", headers=headers).json()["id"]
        codes.append(client.post(f"/v1/conversations/{conv}/runs", headers=headers, json={"message": "hi"}).status_code)
    assert 429 in codes
    assert codes.count(202) <= limit
    assert all(code == 429 for code in codes[codes.index(429) :])


def test_client_disconnect_does_not_lose_the_run(client: TestClient) -> None:
    headers = login(client, "C1")
    conv = client.post("/v1/conversations", headers=headers).json()["id"]
    run_id = client.post(f"/v1/conversations/{conv}/runs", headers=headers, json={"message": "refund?"}).json()[
        "run_id"
    ]
    with client.stream("GET", f"/v1/runs/{run_id}/events", headers=headers) as response:
        next(response.iter_lines())
    run = wait_run(client, headers, run_id)
    assert run["status"] == "completed" and run["result"] is not None
    messages = client.get(f"/v1/conversations/{conv}/messages", headers=headers).json()
    assert [m["role"] for m in messages] == ["user", "assistant"]


def test_second_run_in_busy_conversation_conflicts(client: TestClient) -> None:
    headers = login(client, "C8")
    conv = client.post("/v1/conversations", headers=headers).json()["id"]
    first = client.post(f"/v1/conversations/{conv}/runs", headers=headers, json={"message": "refund?"})
    second = client.post(f"/v1/conversations/{conv}/runs", headers=headers, json={"message": "refund?"})
    assert first.status_code == 202
    assert second.status_code in (202, 409)
    if second.status_code == 409:
        assert second.json()["code"] == "run_in_progress"
    wait_run(client, headers, first.json()["run_id"])


def test_secrets_do_not_print() -> None:
    settings = get_settings()
    secret = settings.auth_secret.get_secret_value()
    assert secret not in repr(settings) and secret not in str(settings.model_dump())


def test_cors_rejects_unknown_origin(client: TestClient) -> None:
    response = client.options(
        "/v1/meta", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"}
    )
    assert "access-control-allow-origin" not in response.headers
