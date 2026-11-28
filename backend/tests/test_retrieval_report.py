import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.api import routes_operator
from tests.conftest import login


def test_operator_reads_the_committed_retrieval_report(client: TestClient) -> None:
    response = client.get("/v1/evaluations/retrieval", headers=login(client, "OP1"))
    assert response.status_code == 200
    on_disk = json.loads(routes_operator.RETRIEVAL_REPORT.read_text())
    body = response.json()
    assert body["methods"].keys() == on_disk["methods"].keys()
    for name, method in on_disk["methods"].items():
        served = body["methods"][name]
        assert served["dev"] == method["dev"]
        assert served["held_out"] == method["held_out"]
        # A method measured without latency (the old keyword search) is served as null, never as a number.
        assert served["latency_ms_p50"] == method.get("latency_ms_p50")
    assert body["embedding_model"] == on_disk["embedding_model"]
    assert body["top_k"] == on_disk["top_k"]


def test_customers_and_delegates_cannot_read_the_retrieval_report(client: TestClient) -> None:
    assert client.get("/v1/evaluations/retrieval", headers=login(client, "C1")).status_code == 403
    assert client.get("/v1/evaluations/retrieval").status_code == 401


def test_missing_retrieval_report_is_null(client: TestClient, monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setattr(routes_operator, "RETRIEVAL_REPORT", tmp_path / "absent.json")
    response = client.get("/v1/evaluations/retrieval", headers=login(client, "OP1"))
    assert response.status_code == 200
    assert response.json() is None
