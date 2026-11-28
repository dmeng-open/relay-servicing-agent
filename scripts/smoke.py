"""Deployment smoke test through the single browser origin. Standard library only.

  python scripts/smoke.py --base http://localhost:8080 --state smoke-state.json
  python scripts/smoke.py --base http://localhost:8080 --state smoke-state.json --after-restart
"""

import argparse
import json
import sys
import urllib.error
import urllib.request
from typing import Any


def call(base: str, method: str, path: str, token: str | None = None, body: Any = None) -> tuple[int, Any, dict[str, str]]:
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(base + path, data=data, method=method)
    if data is not None:
        request.add_header("Content-Type", "application/json")
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.status, json.loads(response.read() or b"null"), dict(response.headers)
    except urllib.error.HTTPError as err:
        return err.code, json.loads(err.read() or b"null"), dict(err.headers)


def check(ok: bool, label: str) -> None:
    print(("PASS " if ok else "FAIL ") + label)
    if not ok:
        sys.exit(1)


def login(base: str, principal: str) -> str:
    status, body, _ = call(base, "POST", "/v1/auth/demo-login", body={"principal_id": principal})
    check(status == 200, f"demo login {principal}")
    return str(body["token"])


def stream(base: str, token: str, run_id: str) -> list[dict[str, Any]]:
    request = urllib.request.Request(f"{base}/v1/runs/{run_id}/events")
    request.add_header("Authorization", f"Bearer {token}")
    events = []
    with urllib.request.urlopen(request, timeout=60) as response:
        for raw in response:
            line = raw.decode().rstrip("\n")
            if line.startswith("data: "):
                events.append(json.loads(line[6:]))
    return events


def fresh(base: str, state_path: str) -> None:
    for path in ("/healthz", "/readyz"):
        status, body, _ = call(base, "GET", path)
        check(status == 200, f"{path} -> {body}")
    status, meta, headers = call(base, "GET", "/v1/meta")
    check(status == 200 and meta["mode"] in ("fixture", "live"), f"meta mode={meta['mode']} model={meta['model']}")
    _, _, page_headers = call(base, "GET", "/v1/meta")
    token = login(base, "C1")
    _, conv, _ = call(base, "POST", "/v1/conversations", token)
    status, started, _ = call(base, "POST", f"/v1/conversations/{conv['id']}/runs", token,
                              {"message": "I returned my bike but I still have a payment due. Why?"})
    check(status == 202, "run accepted 202")
    events = stream(base, token, started["run_id"])
    check([e["seq"] for e in events] == list(range(1, len(events) + 1)), f"SSE through proxy: {len(events)} ordered events")
    check(events[-1]["type"] == "run.completed", "run completed")
    result = events[-1]["data"]
    check("refund:R1" in result["evidence_refs"], "answer cites refund:R1")
    proposal = result["proposal"]
    status, first, _ = call(base, "POST", f"/v1/proposals/{proposal['id']}/approve", token,
                            {"payload_hash": proposal["payload_hash"]})
    check(status == 200 and not first["replayed"], f"approval created {first['case_id']}")
    _, second, _ = call(base, "POST", f"/v1/proposals/{proposal['id']}/approve", token,
                        {"payload_hash": proposal["payload_hash"]})
    check(second == {**first, "replayed": True}, "replay returns the same case")
    status, _, _ = call(base, "GET", "/v1/runs", token)
    check(status == 403, "customer token cannot list operator runs")
    with urllib.request.urlopen(base + "/", timeout=10) as response:
        headers = {k.lower(): v for k, v in response.headers.items()}
        html = response.read().decode()
    check("<div id=\"root\">" in html, "UI served from the same origin")
    check(headers.get("x-content-type-options") == "nosniff" and headers.get("x-frame-options") == "DENY",
          "security headers on UI")
    with open(state_path, "w") as f:
        json.dump({"run_id": started["run_id"], "proposal": proposal, "case_id": first["case_id"]}, f)


def after_restart(base: str, state_path: str) -> None:
    with open(state_path) as f:
        state = json.load(f)
    status, body, _ = call(base, "GET", "/readyz")
    check(status == 200, f"/readyz after restart -> {body}")
    token = login(base, "C1")
    status, run, _ = call(base, "GET", f"/v1/runs/{state['run_id']}", token)
    check(status == 200 and run["status"] == "completed", "run persisted across restart")
    proposal = state["proposal"]
    status, replay, _ = call(base, "POST", f"/v1/proposals/{proposal['id']}/approve", token,
                             {"payload_hash": proposal["payload_hash"]})
    check(status == 200 and replay["case_id"] == state["case_id"] and replay["replayed"],
          f"case {state['case_id']} persisted across restart")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="http://localhost:8080")
    parser.add_argument("--state", default="smoke-state.json")
    parser.add_argument("--after-restart", action="store_true")
    args = parser.parse_args()
    (after_restart if args.after_restart else fresh)(args.base.rstrip("/"), args.state)
    print("SMOKE OK")
