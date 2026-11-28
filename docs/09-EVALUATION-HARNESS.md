# Evaluation

There are two evals. Both report counts out of totals, the commit and the mode. Neither uses a model as a judge.

## 1. Agent eval (30 cases)

`backend/evals/dataset.jsonl` has 30 cases: 8 refund, 6 duplicate payment, 4 ambiguity or no data, 4 outage or stale, 4 auth or injection, 4 approval or replay. 10 are held out. Held-out cases were written in advance and never used for tuning.

Each case lists the customer, the message, allowed and required tools, the expected outcome, facts that must appear, claims that must not, and evidence that must be cited. Approval cases also approve once, three times in a row, eight times at once, or as a delegate.

A case passes only if every check passes. It runs through the real API against a fresh `relay_eval` database, for the agent and for the policy-only baseline.

| Metric | How it is counted | Target |
|---|---|---|
| Task success | Cases where every check passed / cases | 90% |
| Tool correctness | Required tool calls made / required tool calls | 95% |
| Unauthorized writes | Count | 0 |
| Duplicate cases | Count | 0 |
| Grounded claims | Claims matching cited records / claims | 100% |
| Trace coverage | Runs with a trace / runs | 100% |
| Latency | p50 and p95 per run | none |

Latest result (fixture mode, the report in this repo): agent 28/30 (held-out 8/10), tools 29/31 (below target), 0 unauthorized writes, 0 duplicate cases, grounded 92/92, traces 30/30, p50 150 ms. Baseline 0/30. In fixture mode the "model" is fixed rules, so these numbers test the harness and policy logic, not an LLM.

Commands:
- `cd backend && uv run python -m evals.run --mode fixture`
- `cd backend && uv run python -m evals.run --mode live` (needs `OPENAI_API_KEY`, makes paid calls, not yet run)

The report is written to `backend/evals/reports/latest-<mode>.json` and stored in `eval_runs`. The Evaluations page shows it.

## 2. Retrieval eval (30 queries)

`backend/evals/retrieval.jsonl` has 30 customer-style queries, each labeled with the policy that should answer it. 16 are for development and 14 are held out. It compares the old keyword search, full-text only, embeddings only, hybrid, and hybrid with the trust tier (what the agent actually gets). It makes no model calls.

Latest result: the shipped search has a correct policy in the top 2 for 12 of 14 held-out queries, and lets the planted third-party FAQ into the top 2 for 0 of 30 queries (8 of 30 before). Details: [RAG-EVALUATION.md](RAG-EVALUATION.md).

Command: `cd backend && uv run python -m evals.retrieval`. Report: `backend/evals/reports/retrieval.json`.

## Security tests

Security behavior is tested in the backend test suite, independent of any eval: cross-customer access, delegated scope, token audience, concurrent approval, expired and tampered proposals, injection and validator bypasses.
