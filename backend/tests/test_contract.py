import json
from pathlib import Path

from app.main import create_app

COMMITTED = Path(__file__).resolve().parents[2] / "frontend" / "src" / "api" / "openapi.json"


def test_frontend_contract_matches_backend_openapi() -> None:
    fresh = json.loads(json.dumps(create_app().openapi(), sort_keys=True))
    committed = json.loads(COMMITTED.read_text())
    assert fresh == committed, "API changed: run `npm run gen:api` in frontend/ and commit the result"


def test_every_documented_route_exists() -> None:
    paths = create_app().openapi()["paths"]
    required = {
        ("post", "/v1/conversations"),
        ("post", "/v1/conversations/{conversation_id}/runs"),
        ("get", "/v1/runs/{run_id}"),
        ("get", "/v1/runs/{run_id}/events"),
        ("get", "/v1/conversations/{conversation_id}/messages"),
        ("post", "/v1/proposals/{proposal_id}/approve"),
        ("get", "/v1/evaluations/latest"),
        ("post", "/v1/delegated/investigations"),
        ("get", "/healthz"),
        ("get", "/readyz"),
    }
    present = {(method, path) for path, ops in paths.items() for method in ops}
    assert required <= present, required - present
