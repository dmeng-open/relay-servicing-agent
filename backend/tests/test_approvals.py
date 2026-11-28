from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import func, select, update

from app.db.base import session_scope
from app.db.models import Case, Proposal
from tests.conftest import login
from tests.helpers import ask, wait_run


def _proposal(client: TestClient, customer: str = "C1") -> dict[str, Any]:
    run, _, _ = ask(client, customer, "I returned my bike but I still have a payment due. Why?")
    proposal = run["result"]["proposal"]
    assert proposal is not None
    return dict(proposal)


def _approve(client: TestClient, proposal: dict[str, Any], headers: dict[str, str], digest: str | None = None) -> Any:
    return client.post(
        f"/v1/proposals/{proposal['id']}/approve",
        headers=headers,
        json={"payload_hash": digest or proposal["payload_hash"]},
    )


def _cases(proposal_id: str) -> int:
    with session_scope() as s:
        return s.scalar(select(func.count()).select_from(Case).where(Case.proposal_id == proposal_id)) or 0


def test_approval_creates_one_case_and_replay_returns_it(client: TestClient) -> None:
    proposal = _proposal(client)
    headers = login(client, "C1")
    first = _approve(client, proposal, headers)
    assert first.status_code == 200 and first.json()["replayed"] is False
    second = _approve(client, proposal, headers)
    assert second.json() == {**first.json(), "replayed": True}
    assert _cases(proposal["id"]) == 1


def test_concurrent_approvals_create_exactly_one_case(client: TestClient) -> None:
    proposal = _proposal(client)
    headers = login(client, "C1")
    with ThreadPoolExecutor(max_workers=10) as pool:
        responses = list(pool.map(lambda _: _approve(client, proposal, headers), range(10)))
    assert {r.status_code for r in responses} == {200}
    assert len({r.json()["case_id"] for r in responses}) == 1
    assert sum(not r.json()["replayed"] for r in responses) == 1
    assert _cases(proposal["id"]) == 1


def test_other_customer_cannot_approve(client: TestClient) -> None:
    proposal = _proposal(client)
    assert _approve(client, proposal, login(client, "C2")).status_code == 404
    assert _cases(proposal["id"]) == 0


def test_operator_cannot_approve(client: TestClient) -> None:
    proposal = _proposal(client)
    response = _approve(client, proposal, login(client, "OP1"))
    assert response.status_code == 403 and response.json()["code"] == "forbidden_scope"


def test_tampered_payload_hash_conflicts(client: TestClient) -> None:
    proposal = _proposal(client)
    response = _approve(client, proposal, login(client, "C1"), digest="0" * 64)
    assert response.status_code == 409 and response.json()["code"] == "payload_mismatch"
    assert _cases(proposal["id"]) == 0


def test_expired_proposal_cannot_be_approved(client: TestClient) -> None:
    proposal = _proposal(client)
    with session_scope() as s:
        s.execute(
            update(Proposal)
            .where(Proposal.id == proposal["id"])
            .values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
        )
    response = _approve(client, proposal, login(client, "C1"))
    assert response.status_code == 409 and response.json()["code"] == "proposal_expired"
    with session_scope() as s:
        assert s.get(Proposal, proposal["id"]).status == "EXPIRED"  # type: ignore[union-attr]
    assert _cases(proposal["id"]) == 0


def test_replay_after_expiry_still_returns_original_case(client: TestClient) -> None:
    proposal = _proposal(client)
    headers = login(client, "C1")
    case_id = _approve(client, proposal, headers).json()["case_id"]
    with session_scope() as s:
        s.execute(
            update(Proposal)
            .where(Proposal.id == proposal["id"])
            .values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
        )
    assert _approve(client, proposal, headers).json() == {"case_id": case_id, "status": "CREATED", "replayed": True}


def test_delegated_grant_is_read_only(client: TestClient) -> None:
    customer = login(client, "C1")
    grant = client.post("/v1/delegated/grants", headers=customer)
    assert grant.status_code == 201 and grant.json()["scope"] == ["read"]
    delegate = {"Authorization": f"Bearer {grant.json()['token']}"}

    started = client.post(
        "/v1/delegated/investigations", headers=delegate, json={"message": "Why is my payment due after my refund?"}
    )
    assert started.status_code == 202
    run = wait_run(client, delegate, started.json()["run_id"])
    assert run["result"]["outcome"] == "answered"
    proposal = run["result"]["proposal"]

    denied = _approve(client, proposal, delegate)
    assert denied.status_code == 403 and denied.json()["code"] == "forbidden_scope"
    assert _cases(proposal["id"]) == 0
    assert client.post("/v1/conversations", headers=delegate).status_code == 401
    assert client.post("/v1/delegated/grants", headers=delegate).status_code == 401
    assert client.get("/v1/runs", headers=delegate).status_code == 401

    other, _, _ = ask(client, "C2", "Did I pay twice?")
    assert client.get(f"/v1/runs/{other['id']}", headers=delegate).status_code == 404

    assert _approve(client, proposal, customer).status_code == 200


def test_customer_token_cannot_call_delegated_endpoint(client: TestClient) -> None:
    response = client.post("/v1/delegated/investigations", headers=login(client, "C1"), json={"message": "hi"})
    assert response.status_code == 401


def test_domain_approve_races_on_separate_sessions() -> None:
    import threading

    from app.domain.approvals import approve, create_proposal

    with session_scope() as s:
        p = create_proposal(
            s,
            run_id=_any_run_id(),
            customer_id="C1",
            loan_id="L1",
            reason="race",
            evidence_refs=["loan:L1"],
            ttl=timedelta(minutes=5),
        )
        pid, digest = p.id, p.payload_hash
    barrier = threading.Barrier(10)
    results: list[tuple[str, bool]] = []
    lock = threading.Lock()

    def worker() -> None:
        barrier.wait()
        with session_scope() as s:
            outcome = approve(s, proposal_id=pid, actor_id="C1", presented_hash=digest, now=datetime.now(UTC))
        with lock:
            results.append((outcome.case_id, outcome.replayed))

    threads = [threading.Thread(target=worker) for _ in range(10)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(10)
    assert len(results) == 10
    assert len({case for case, _ in results}) == 1
    assert sum(not replayed for _, replayed in results) == 1
    assert _cases(pid) == 1


def _any_run_id() -> str:
    import uuid

    from app.db.models import Conversation, Run

    conv_id, run_id = str(uuid.uuid4()), str(uuid.uuid4())
    with session_scope() as s:
        s.add(Conversation(id=conv_id, customer_id="C1"))
        s.flush()
        s.add(
            Run(
                id=run_id,
                conversation_id=conv_id,
                customer_id="C1",
                actor_id="C1",
                delegated=False,
                message="race",
                status="completed",
                mode="fixture",
                model="test",
            )
        )
    return run_id
