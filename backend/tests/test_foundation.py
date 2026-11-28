from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.db.base import session_scope
from app.db.seed import seed
from app.domain import accounts
from app.security.tokens import API_AUDIENCE, DELEGATED_AUDIENCE, ROLE_SCOPES, Principal, TokenError, issue, verify
from tests.conftest import login


def test_health_and_ready(client: TestClient) -> None:
    assert client.get("/healthz").json() == {"status": "ok"}
    ready = client.get("/readyz")
    assert ready.status_code == 200
    assert ready.json()["status"] == "ready"


def test_meta_reports_fixture_mode(client: TestClient) -> None:
    assert client.get("/v1/meta").json()["mode"] == "fixture"


def test_seed_is_idempotent() -> None:
    with session_scope() as s:
        first = seed(s)
    with session_scope() as s:
        second = seed(s)
    assert first == second
    assert first["loans"] == 8


def test_errors_are_structured(client: TestClient) -> None:
    response = client.post("/v1/auth/demo-login", json={"principal_id": "NOPE"})
    body = response.json()
    assert response.status_code == 404
    assert set(body) == {"code", "message", "request_id"}
    assert body["request_id"] == response.headers["x-request-id"]


def test_invalid_input_is_422(client: TestClient) -> None:
    response = client.post("/v1/auth/demo-login", json={})
    assert response.status_code == 422
    assert response.json()["code"] == "invalid_input"


def _customer(cid: str = "C1") -> Principal:
    return Principal(id=cid, role="customer", customer_id=cid, scopes=ROLE_SCOPES["customer"], display_name=cid)


def test_token_round_trip() -> None:
    token, _ = issue(get_settings(), _customer())
    principal = verify(get_settings(), token, API_AUDIENCE)
    assert principal.customer_id == "C1"
    assert principal.can("approve")


def test_expired_token_rejected() -> None:
    token, _ = issue(get_settings(), _customer(), now=datetime.now(UTC) - timedelta(hours=2))
    with pytest.raises(TokenError, match="ExpiredSignature"):
        verify(get_settings(), token, API_AUDIENCE)


def test_wrong_audience_rejected() -> None:
    token, _ = issue(get_settings(), _customer())
    with pytest.raises(TokenError, match="InvalidAudience"):
        verify(get_settings(), token, DELEGATED_AUDIENCE)


def test_tampered_token_rejected() -> None:
    token, _ = issue(get_settings(), _customer())
    claims = jwt.decode(token, options={"verify_signature": False})
    claims["cid"] = "C2"
    forged = jwt.encode(claims, "x" * 40, algorithm="HS256")
    with pytest.raises(TokenError, match="InvalidSignature"):
        verify(get_settings(), forged, API_AUDIENCE)


def test_scope_cannot_exceed_role() -> None:
    claims = {
        "sub": "D1",
        "role": "delegate",
        "cid": "C1",
        "scope": "read approve operate",
        "aud": DELEGATED_AUDIENCE,
        "iss": "relay-demo",
        "iat": datetime.now(UTC),
        "exp": datetime.now(UTC) + timedelta(minutes=5),
    }
    token = jwt.encode(claims, get_settings().auth_secret.get_secret_value(), algorithm="HS256")
    assert verify(get_settings(), token, DELEGATED_AUDIENCE).scopes == ("read",)


def test_missing_bearer_is_401(client: TestClient) -> None:
    assert client.get("/v1/runs", headers={}).status_code in (401, 404)


def test_operator_login(client: TestClient) -> None:
    assert login(client, "OP1")["Authorization"].startswith("Bearer ")


def test_reads_are_scoped_to_owner() -> None:
    with session_scope() as s:
        assert [e.source_id for e in accounts.list_loans(s, "C1")] == ["loan:L1"]
        assert accounts.list_loans(s, "C3") == []
        with pytest.raises(accounts.LoanNotFoundError):
            accounts.get_refund(s, "C1", "L2")
        with pytest.raises(accounts.LoanNotFoundError):
            accounts.list_payments(s, "C1", "DOES-NOT-EXIST")


def test_tool_outputs_carry_source_and_time() -> None:
    with session_scope() as s:
        refund = accounts.get_refund(s, "C1", "L1")
        schedule = accounts.get_schedule(s, "C1", "L1")
    assert refund[0].source_id == "refund:R1"
    assert refund[0].facts["status"] == "PENDING"
    assert refund[0].facts["amount_cents"] == 60000
    assert schedule[0].facts["amount_cents"] == 15000
    assert schedule[0].observed_at.tzinfo is not None
