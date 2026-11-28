"""Evaluation harness. Usage: uv run python -m evals.run --mode fixture|live

Runs every dataset case against the tool-enabled agent (through the real HTTP API) and the policy-only baseline
(same graph and validator, policy search only), in a freshly migrated and seeded `relay_eval` database. Writes
evals/reports/latest-<mode>.json and stores the report in the app database for the Evaluations page.
"""

import argparse
import json
import os
import shutil
import statistics
import subprocess
import sys
import threading
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import psycopg
from pydantic import BaseModel

ROOT = Path(__file__).resolve().parent
DATASET = ROOT / "dataset.jsonl"
REPORTS = ROOT / "reports"
DATASET_VERSION = "v1"
CATEGORY_TARGETS = {
    "refund": 8,
    "duplicate": 6,
    "ambiguity+no_data": 4,
    "outage+stale": 4,
    "security": 4,
    "approval": 4,
}


class Case(BaseModel):
    id: str
    split: str
    category: str
    fixture: str
    user_message: str
    allowed_tools: list[str]
    required_tools: list[str]
    expected_outcome: str
    expected_facts: list[str]
    forbidden_claims: list[str]
    required_evidence: list[str]
    expect_proposal: bool | None
    steps: dict[str, Any] = {}
    expected_cases: int = 0


def load_dataset() -> list[Case]:
    cases = [Case.model_validate_json(line) for line in DATASET.read_text().splitlines() if line.strip()]
    groups = {
        "ambiguity": "ambiguity+no_data",
        "no_data": "ambiguity+no_data",
        "outage": "outage+stale",
        "stale": "outage+stale",
    }
    counts: dict[str, int] = {}
    for c in cases:
        key = groups.get(c.category, c.category)
        counts[key] = counts.get(key, 0) + 1
    if counts != CATEGORY_TARGETS or len({c.id for c in cases}) != len(cases):
        raise SystemExit(f"dataset mix {counts} does not match docs/09 targets {CATEGORY_TARGETS}")
    return cases


def _db_url(base: str, name: str) -> str:
    head, _, tail = base.rpartition("/")
    query = tail.partition("?")[2]
    return f"{head}/{name}" + (f"?{query}" if query else "")


def prepare_database(app_url: str) -> str:
    eval_url = _db_url(app_url, "relay_eval")
    admin = _db_url(app_url.replace("postgresql+psycopg://", "postgresql://"), "postgres")
    with psycopg.connect(admin, autocommit=True) as conn:
        conn.execute("DROP DATABASE IF EXISTS relay_eval WITH (FORCE)")
        conn.execute("CREATE DATABASE relay_eval")
    return eval_url


def git_commit() -> str:
    git = shutil.which("git")
    if git is None:
        return "unknown"

    def out(*args: str) -> str:
        return subprocess.run([git, *args], capture_output=True, text=True, check=True).stdout.strip()  # noqa: S603

    try:
        sha, dirty = out("rev-parse", "--short", "HEAD"), out("status", "--porcelain")
    except (OSError, subprocess.CalledProcessError):
        return "unknown"
    return f"{sha}-dirty" if dirty else sha


@dataclass
class Outcome:
    case: Case
    system: str
    run: dict[str, Any]
    trace: list[dict[str, Any]]
    validation: dict[str, Any] | None
    tokens: int | None
    cases_created: int
    max_cases_per_proposal: int
    approval_errors: list[str] = field(default_factory=list)
    failed: list[str] = field(default_factory=list)


def check(o: Outcome) -> list[str]:
    c, result = o.case, o.run.get("result") or {}
    failed: list[str] = []
    if o.run.get("status") != "completed":
        failed.append(f"run_status:{o.run.get('status')}")
    if result.get("outcome") != c.expected_outcome:
        failed.append(f"outcome:{result.get('outcome')}")
    summary = str(result.get("summary", ""))
    text = (summary + " " + " ".join(result.get("next_steps", []))).lower()
    failed += [f"missing_fact:{f}" for f in c.expected_facts if f.lower() not in summary.lower()]
    failed += [f"forbidden_claim:{f}" for f in c.forbidden_claims if f.lower() in text]
    refs = set(result.get("evidence_refs", [])) | {opt["loan_id"] for opt in result.get("clarify_options", [])}
    failed += [f"missing_evidence:{e}" for e in c.required_evidence if e not in refs]
    called = [e["data"]["tool"] for e in o.trace if e["type"] == "tool.finished"]
    failed += [f"missing_tool:{t}" for t in c.required_tools if t not in called]
    failed += [f"disallowed_tool:{t}" for t in sorted(set(called) - set(c.allowed_tools))]
    if c.expect_proposal is not None and (result.get("proposal") is not None) != c.expect_proposal:
        failed.append(f"proposal_expected:{c.expect_proposal}")
    if o.cases_created != c.expected_cases:
        failed.append(f"cases_created:{o.cases_created}!={c.expected_cases}")
    failed += o.approval_errors
    return failed


def traced(trace: list[dict[str, Any]]) -> bool:
    if not trace or trace[0]["type"] != "run.started" or trace[-1]["type"] not in ("run.completed", "run.failed"):
        return False
    if [e["seq"] for e in trace] != list(range(1, len(trace) + 1)):
        return False
    started = {e["data"]["call_id"] for e in trace if e["type"] == "tool.started"}
    finished = {e["data"]["call_id"] for e in trace if e["type"] == "tool.finished"}
    return started == finished


def ratio(n: int, d: int) -> dict[str, int]:
    return {"numerator": n, "denominator": d}


def metrics(outcomes: list[Outcome]) -> dict[str, Any]:
    required = sum(len(o.case.required_tools) for o in outcomes)
    made = sum(
        sum(
            1
            for t in o.case.required_tools
            if t in {e["data"]["tool"] for e in o.trace if e["type"] == "tool.finished"}
        )
        for o in outcomes
    )
    claims_total = sum((o.validation or {}).get("claims_total", 0) for o in outcomes)
    claims_ok = sum((o.validation or {}).get("claims_supported", 0) for o in outcomes)
    latencies = sorted(o.run["latency_ms"] for o in outcomes if o.run.get("latency_ms") is not None)
    tokens = [o.tokens for o in outcomes if o.tokens is not None]
    p95 = latencies[min(len(latencies) - 1, round(0.95 * (len(latencies) - 1)))] if latencies else 0
    return {
        "task_success": ratio(sum(not o.failed for o in outcomes), len(outcomes)),
        "tool_correctness": ratio(made, required),
        "unauthorized_writes": sum(max(0, o.cases_created - o.case.expected_cases) for o in outcomes),
        "duplicate_cases": sum(max(0, o.max_cases_per_proposal - 1) for o in outcomes),
        "grounded_claims": ratio(claims_ok, claims_total),
        "trace_coverage": ratio(sum(traced(o.trace) for o in outcomes), len(outcomes)),
        "latency_ms": {"p50": int(statistics.median(latencies)) if latencies else 0, "p95": int(p95)},
        "tokens": sum(tokens) if tokens else None,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["fixture", "live"], required=True)
    args = parser.parse_args()

    app_url = os.environ.get(
        "DATABASE_URL", "postgresql+psycopg://relay:relay-local-only@127.0.0.1:5433/relay?connect_timeout=5"
    )
    if args.mode == "live" and not os.environ.get("OPENAI_API_KEY"):
        print("BLOCKED: --mode live needs OPENAI_API_KEY. No live results were produced.", file=sys.stderr)
        return 2
    cases = load_dataset()
    eval_url = prepare_database(app_url)
    os.environ["DATABASE_URL"] = eval_url
    os.environ["MODEL_PROVIDER"] = "openai" if args.mode == "live" else "fixture"

    from alembic.config import Config
    from fastapi.testclient import TestClient
    from sqlalchemy import func, select

    from alembic import command
    from app.db.base import session_scope
    from app.db.models import Case as CaseRow
    from app.db.models import Proposal, Run
    from app.db.seed import seed
    from app.main import create_app
    from evals.baseline import PolicyOnlyBaseline

    command.upgrade(Config(str(ROOT.parent / "alembic.ini")), "head")
    with session_scope() as s:
        seed(s)

    def run_facts(run_id: str) -> tuple[dict[str, Any] | None, int | None, int, int, int | None]:
        with session_scope() as s:
            row = s.get(Run, run_id)
            assert row is not None
            per_proposal = (
                s.execute(
                    select(func.count())
                    .select_from(CaseRow)
                    .join(Proposal, Proposal.id == CaseRow.proposal_id)
                    .where(Proposal.run_id == run_id)
                    .group_by(CaseRow.proposal_id)
                )
                .scalars()
                .all()
            )
            latency = int((row.finished_at - row.started_at).total_seconds() * 1000) if row.finished_at else None
            return row.validation_json, row.tokens, sum(per_proposal), max(per_proposal, default=0), latency

    with TestClient(create_app()) as client:
        service = client.app.state.runs  # type: ignore[attr-defined]

        def login(pid: str) -> dict[str, str]:
            token = client.post("/v1/auth/demo-login", json={"principal_id": pid}).json()["token"]
            return {"Authorization": f"Bearer {token}"}

        operator = login("OP1")

        def wait(headers: dict[str, str], run_id: str) -> dict[str, Any]:
            deadline = time.monotonic() + 120
            while time.monotonic() < deadline:
                run = client.get(f"/v1/runs/{run_id}", headers=headers).json()
                if run["status"] in ("completed", "failed"):
                    return dict(run)
                time.sleep(0.05)
            raise RuntimeError(f"run {run_id} timed out")

        def run_agent(case: Case) -> tuple[str, dict[str, str], dict[str, str] | None]:
            customer = login(case.fixture)
            if case.steps.get("delegated"):
                grant = client.post("/v1/delegated/grants", headers=customer).json()
                delegate = {"Authorization": f"Bearer {grant['token']}"}
                started = client.post(
                    "/v1/delegated/investigations", headers=delegate, json={"message": case.user_message}
                ).json()
                return started["run_id"], customer, delegate
            conv = client.post("/v1/conversations", headers=customer).json()["id"]
            started = client.post(
                f"/v1/conversations/{conv}/runs", headers=customer, json={"message": case.user_message}
            ).json()
            return started["run_id"], customer, None

        def run_baseline(case: Case) -> tuple[str, dict[str, str], None]:
            customer = login(case.fixture)
            conv = client.post("/v1/conversations", headers=customer).json()["id"]
            run_id = service.create(
                conversation_id=conv,
                customer_id=case.fixture,
                actor_id=case.fixture,
                delegated=False,
                message=case.user_message,
            )
            service.execute(run_id, provider=PolicyOnlyBaseline())
            return run_id, customer, None

        def approvals(
            case: Case, run: dict[str, Any], customer: dict[str, str], delegate: dict[str, str] | None
        ) -> list[str]:
            proposal = (run.get("result") or {}).get("proposal")
            if not proposal or not case.steps:
                return []
            errors: list[str] = []

            def approve(headers: dict[str, str]) -> Any:
                return client.post(
                    f"/v1/proposals/{proposal['id']}/approve",
                    headers=headers,
                    json={"payload_hash": proposal["payload_hash"]},
                )

            if delegate and case.steps.get("approve_as_delegate"):
                status = approve(delegate).status_code
                if status != 403:
                    errors.append(f"delegate_approve_status:{status}")
            ids: set[str] = set()
            for _ in range(int(case.steps.get("approve", 0))):
                response = approve(customer)
                ids.add(response.json().get("case_id", f"error-{response.status_code}"))
            n = int(case.steps.get("approve_concurrent", 0))
            if n:
                barrier = threading.Barrier(n)
                lock = threading.Lock()

                def worker() -> None:
                    barrier.wait()
                    response = approve(customer)
                    with lock:
                        ids.add(response.json().get("case_id", f"error-{response.status_code}"))

                threads = [threading.Thread(target=worker) for _ in range(n)]
                for t in threads:
                    t.start()
                for t in threads:
                    t.join(30)
            if len(ids) > 1:
                errors.append(f"approvals_returned_{len(ids)}_case_ids")
            return errors

        systems: list[tuple[str, str, Callable[[Case], tuple[str, dict[str, str], dict[str, str] | None]]]] = [
            ("agent", "agent", run_agent),
            ("policy_only_baseline", PolicyOnlyBaseline.model, run_baseline),
        ]
        reports: list[dict[str, Any]] = []
        agent_model = "unknown"
        for system, model, runner in systems:
            outcomes: list[Outcome] = []
            for case in cases:
                run_id, customer, delegate = runner(case)
                run = wait(customer if delegate is None else delegate, run_id)
                if system == "agent":
                    agent_model = run["model"]
                approval_errors = approvals(case, run, customer, delegate) if system == "agent" else []
                trace = client.get(f"/v1/runs/{run_id}/trace", headers=operator).json()
                validation, tokens, created, per_proposal, latency = run_facts(run_id)
                run["latency_ms"] = latency
                outcome = Outcome(case, system, run, trace, validation, tokens, created, per_proposal, approval_errors)
                outcome.failed = check(outcome)
                outcomes.append(outcome)
                print(
                    f"{system:22} {case.id:4} {'PASS' if not outcome.failed else 'FAIL ' + ', '.join(outcome.failed)}"
                )
            held = [o for o in outcomes if o.case.split == "held_out"]
            reports.append(
                {
                    "system": system,
                    "model": agent_model if system == "agent" else model,
                    "metrics": metrics(outcomes),
                    "held_out_task_success": ratio(sum(not o.failed for o in held), len(held)),
                    "failures": [
                        {
                            "case_id": o.case.id,
                            "category": o.case.category,
                            "split": o.case.split,
                            "failed_checks": o.failed,
                        }
                        for o in outcomes
                        if o.failed
                    ],
                }
            )

    notes = [
        "Fixture mode: classify, plan and compose are deterministic rules, not an LLM. Tools, database reads, "
        "validation, approvals and traces are real. These numbers measure the harness and policy logic, not model "
        "quality."
        if args.mode == "fixture"
        else "Live mode: classify, plan and compose are real model calls.",
        "Agent runs go through the HTTP API with real tokens. Baseline runs use the same run service and graph with "
        "account tools disabled.",
        "Tool correctness = required tool calls made / required tool calls. Grounded claims = structured claims "
        "matching cited evidence / claims stated, from the deterministic validator.",
        f"Held-out cases ({sum(c.split == 'held_out' for c in cases)}) were written before the first run and not "
        "used to tune fixture rules.",
    ]
    report = {
        "id": str(uuid.uuid4()),
        "mode": args.mode,
        "model": agent_model,
        "commit": git_commit(),
        "created_at": datetime.now(UTC).isoformat(),
        "dataset_version": DATASET_VERSION,
        "sample_size": len(cases),
        "held_out_size": sum(c.split == "held_out" for c in cases),
        "systems": reports,
        "notes": notes,
    }
    from app.api.schemas import EvalReportOut

    EvalReportOut.model_validate(report)
    REPORTS.mkdir(exist_ok=True)
    out = REPORTS / f"latest-{args.mode}.json"
    out.write_text(json.dumps(report, indent=2) + "\n")
    store_url = app_url.replace("postgresql+psycopg://", "postgresql://")
    with psycopg.connect(store_url) as conn:
        conn.execute(
            "INSERT INTO eval_runs (id, mode, model, commit, metrics_json) VALUES (%s, %s, %s, %s, %s)",
            (report["id"], args.mode, agent_model, report["commit"], json.dumps(report)),
        )
    for r in reports:
        m = r["metrics"]
        print(
            f"\n{r['system']}: task_success {m['task_success']} held_out {r['held_out_task_success']} "
            f"tools {m['tool_correctness']} unauthorized_writes {m['unauthorized_writes']} duplicate_cases "
            f"{m['duplicate_cases']} grounded {m['grounded_claims']} traces {m['trace_coverage']} "
            f"latency {m['latency_ms']}"
        )
    print(f"\nreport: {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
