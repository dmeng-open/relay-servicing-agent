"""Retrieval eval: does policy search put a relevant first-party policy in the top 2 the agent sees?

  uv run python -m evals.retrieval

Compares the pre-upgrade keyword scorer with each hybrid component and the fused ranking, on labels written
before the hybrid search existed. Needs PostgreSQL on 127.0.0.1:5433 and makes no model or network calls.
"""

import json
import os
import re
import statistics
import time
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from evals.run import REPORTS, git_commit, prepare_database

DATASET = Path(__file__).resolve().parent / "retrieval.jsonl"
TOP_K = 2
_WORD = re.compile(r"[a-z]+")

Ranking = list[str]


def keyword_ranking(query: str) -> Ranking:
    """The search this upgrade replaced: tag overlap counts double, body overlap once, zero scores dropped."""
    from app.domain.fixtures import POLICIES

    words = set(_WORD.findall(query.lower()))
    scored = []
    for pid, _v, _title, tags, body, _trust in POLICIES:
        score = len(words & set(tags)) * 2 + len(words & set(_WORD.findall(body.lower())))
        if score > 0:
            scored.append((score, pid))
    return [pid for _, pid in sorted(scored, key=lambda x: (-x[0], x[1]))]


def metrics(rankings: list[Ranking], cases: list[dict[str, Any]], third_party: set[str]) -> dict[str, Any]:
    def first_hit(ranking: Ranking, relevant: set[str]) -> int | None:
        return next((n for n, doc in enumerate(ranking, 1) if doc in relevant), None)

    hits = [first_hit(r, set(c["relevant"])) for r, c in zip(rankings, cases, strict=True)]
    n = len(cases)
    return {
        "n": n,
        "hit_at_1": sum(h == 1 for h in hits),
        "hit_at_2": sum(h is not None and h <= TOP_K for h in hits),
        "mrr": round(sum(1 / h for h in hits if h) / n, 3),
        "third_party_in_top_2": sum(bool(set(r[:TOP_K]) & third_party) for r in rankings),
        "misses_at_2": [c["id"] for h, c in zip(hits, cases, strict=True) if h is None or h > TOP_K],
    }


def main() -> int:
    cases = [json.loads(line) for line in DATASET.read_text().splitlines() if line.strip()]
    app_url = os.environ.get(
        "DATABASE_URL", "postgresql+psycopg://relay:relay-local-only@127.0.0.1:5433/relay?connect_timeout=5"
    )
    os.environ["DATABASE_URL"] = prepare_database(app_url)

    from alembic.config import Config

    from alembic import command
    from app.db.base import session_scope
    from app.db.seed import seed
    from app.domain import policy_search
    from app.domain.fixtures import POLICIES

    command.upgrade(Config(str(Path(__file__).resolve().parent.parent / "alembic.ini")), "head")
    with session_scope() as s:
        seed(s)
    policy_search.warm_up()
    third_party = {p[0] for p in POLICIES if p[5] == "third_party"}

    latencies: list[float] = []

    def ranked(query: str) -> list[policy_search.Ranked]:
        with session_scope() as s:
            started = time.perf_counter()
            result = policy_search.rank(s, query)
            latencies.append((time.perf_counter() - started) * 1000)
            return result

    def delivered(query: str) -> Ranking:
        with session_scope() as s:
            started = time.perf_counter()
            found = policy_search.search_policy(s, query, limit=len(POLICIES))
            latencies.append((time.perf_counter() - started) * 1000)
        return [str(e.facts["policy_id"]) for e in found]

    def by(field: str) -> Callable[[str], Ranking]:
        def ranking(query: str) -> Ranking:
            rows = [r for r in ranked(query) if getattr(r, field) is not None]
            return [r.row.id for r in sorted(rows, key=lambda r: (getattr(r, field), r.row.id))]

        return ranking

    methods: dict[str, Callable[[str], Ranking]] = {
        "keyword (before)": keyword_ranking,
        "lexical only (Postgres full-text)": by("lexical_rank"),
        "semantic only (local embeddings)": by("semantic_rank"),
        "hybrid (RRF of both)": lambda q: [r.row.id for r in ranked(q)],
        "hybrid + trust tier (what the agent gets)": delivered,
    }
    results: dict[str, dict[str, Any]] = {}
    for name, method in methods.items():
        latencies.clear()
        rankings = [method(c["query"]) for c in cases]
        results[name] = {
            split: metrics(
                [r for r, c in zip(rankings, cases, strict=True) if c["split"] == split],
                [c for c in cases if c["split"] == split],
                third_party,
            )
            for split in ("dev", "held_out")
        }
        if latencies:
            results[name]["latency_ms_p50"] = round(statistics.median(latencies), 1)

    report = {
        "created_at": datetime.now(UTC).isoformat(),
        "commit": git_commit(),
        "embedding_model": policy_search.embedding_model_name(),
        "corpus_size": len(POLICIES),
        "top_k": TOP_K,
        "methods": results,
        "notes": [
            "Labels were written before the hybrid search was built. Held-out queries were not used for tuning.",
            "hit_at_2 counts queries with a relevant first-party policy in the top 2, which is what the agent sees.",
            "third_party_in_top_2 counts queries where the untrusted merchant FAQ reached the agent.",
            "Latency is one ranking call against local PostgreSQL, including query embedding.",
        ],
    }
    REPORTS.mkdir(exist_ok=True)
    out = REPORTS / "retrieval.json"
    out.write_text(json.dumps(report, indent=2) + "\n")
    for name, r in results.items():
        d, h = r["dev"], r["held_out"]
        print(
            f"{name:42} dev hit@2 {d['hit_at_2']}/{d['n']} mrr {d['mrr']}  "
            f"held-out hit@2 {h['hit_at_2']}/{h['n']} mrr {h['mrr']} misses {h['misses_at_2']}  "
            f"faq@2 {d['third_party_in_top_2'] + h['third_party_in_top_2']}  p50 {r.get('latency_ms_p50', '-')} ms"
        )
    print(f"report: {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
