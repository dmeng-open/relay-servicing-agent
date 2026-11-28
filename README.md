# Relay

**An AI customer-servicing agent that proves its answers.** It reads the customer's own records, cites every fact, checks its answer in code before showing it, and hands off to a person when it can't prove something.

![License: MIT](https://img.shields.io/badge/license-MIT-blue)
![Python 3.12](https://img.shields.io/badge/python-3.12-3776ab)
![FastAPI](https://img.shields.io/badge/FastAPI-0.165-009688)
![LangGraph](https://img.shields.io/badge/LangGraph-1.2-1c3c3c)
![React 19](https://img.shields.io/badge/React-19-61dafb)
![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-336791)

> Independent demo with fictional data. No real customers, no real money, and no connection to Affirm or any other company. Nothing in Relay can change an account.

![A customer asks why a payment is still due after a return. Relay answers with numbered citations, a refund overview, the next payment and the loan, and an account panel lists only the records it read.](docs/screenshots/after/desktop-refund-answer.png)

## Contents

- [What it does](#what-it-does)
- [Why it's interesting](#why-its-interesting)
- [Quick start](#quick-start)
- [Screenshots](#screenshots)
- [How it works](#how-it-works)
- [Results](#results)
- [Repository layout](#repository-layout)
- [Documentation](#documentation)
- [Develop and test](#develop-and-test)
- [Live mode](#live-mode)
- [Limitations](#limitations)
- [How this was built](#how-this-was-built)
- [License](#license)

## What it does

A customer of a fictional installment-loan company asks a question. For example:

> *"I returned my bike but I still have a payment due. Why?"*

Relay's agent:

1. Finds the customer's loan, or asks which one if they have several.
2. Searches the company's policy for the rule that applies.
3. Reads the loan, refund and payment schedule with read-only tools.
4. Writes an answer: *"Your $600.00 refund on loan L1 is still pending. A pending refund does not change your payment schedule. Your next installment of $150.00 is still due Dec 5."* Each fact links to the record it came from.
5. Checks every amount, status and citation against those records in code. If anything doesn't match, the customer gets a safe handoff instead.
6. Offers to open a servicing case. Nothing happens until the customer clicks Approve, and clicking twice still creates only one case.

It also handles possible duplicate charges, customers with no loans, system outages, questions about someone else's loan, and prompt-injection attempts. A customer can give their own software agent a short-lived, read-only token to ask on their behalf.

## Why it's interesting

- **The model suggests, code decides.** The language model picks tools and drafts text. Code validates every fact and is the only thing that can write.
- **Every fact has a source.** Answers cite records by ID, and the screen shows each one next to the answer.
- **Safe failure.** A timeout, a bad model reply or a failed check becomes a clear handoff, never a guess.
- **One write, made safe twice.** Approval locks the proposal row, checks the person, payload hash and expiry, and the database refuses a second case. Tested with 10 approvals at once.
- **A real trace.** Every tool call, with inputs, outputs and timing, is saved before it is shown. Private model reasoning is never logged.
- **Untrusted text stays data.** A planted merchant FAQ tries to make the agent lie. Search ranks it below real policy, and the checker blocks its claims.
- **Honest numbers.** The evals report counts out of totals, held-out cases and misses, including a target that isn't met.

The reasoning behind each choice, and what it costs, is in [DESIGN-PHILOSOPHY.md](docs/DESIGN-PHILOSOPHY.md).

## Quick start

You need Docker with Compose v2.

```bash
git clone https://github.com/dmeng-open/relay-servicing-agent.git
cd relay-servicing-agent
docker compose up --build
```

Open http://localhost:8080. Pick a scenario in the Workspace and click **Send**. The badge at the top shows the mode:

- **Fixture mode.** The default. Fixed rules stand in for the model, so results repeat exactly and no API key is needed. Everything else is real: database, policy search, tools, checks, approvals and traces.
- **Live model.** A real OpenAI model makes the decisions. See [Live mode](#live-mode).

Things to try:

| Scenario | What to look for |
|---|---|
| Payment due after return | Cited answer, trace, then Approve and Approve again (same case) |
| Possible duplicate payment | A pending charge is not called a duplicate |
| Which loan? | The agent asks which loan you mean |
| Refund system timeout | One retry, then a safe handoff |
| Another customer's loan | "Not found", with nothing leaked |
| Prompt injection | The agent ignores the instructions |

The **Agent Runs** and **Evaluations** pages show the operator view. **Personal Agent** shows the read-only token, whose approval attempt is refused.

## Screenshots

| | |
|---|---|
| ![Case confirmation after a repeat approval returned the same case](docs/screenshots/after/desktop-approval-replay.png) | ![Agent Runs with outcome filters, search and summary counts](docs/screenshots/after/desktop-operator-runs.png) |
| **Approval.** A repeat click returns the original case. | **Operator view.** Every run and its trace. Here, a lookup of another customer's loan is denied. |
| ![Evaluation Center with agent metrics against targets](docs/screenshots/after/desktop-evaluations.png) | ![Retrieval Inspector showing the query, the hybrid pipeline and each delivered policy's keyword and meaning rank](docs/screenshots/after/desktop-trace-retrieval.png) |
| **Evaluations.** The measured report, with failures listed. | **Policy evidence.** Where a policy came from and why it ranked. |

More, including every page at five widths: [docs/screenshots/after/](docs/screenshots/after/). The pre-redesign UI is in [docs/screenshots/before/](docs/screenshots/before/). The redesign is described in [UI-TRANSFORMATION-REPORT.md](docs/UI-TRANSFORMATION-REPORT.md).

## How it works

```mermaid
flowchart LR
    UI["Browser: React app"] --> WEB["nginx: one origin"]
    PA["Customer's personal agent"] --> WEB
    WEB --> API["FastAPI: auth and ownership checks"]
    API --> LOOP["Agent loop (LangGraph)"]
    LOOP --> SEARCH["Policy search: full-text plus local embeddings"]
    LOOP --> TOOLS["Six read-only tools"]
    LOOP --> MODEL["Model: fixed rules or OpenAI"]
    LOOP --> CHECK["Answer checker"]
    API --> APPROVE["Approval service: the only write"]
    SEARCH --> DB[("PostgreSQL")]
    TOOLS --> DB
    APPROVE --> DB
    LOOP -->|"events saved, then streamed"| DB
```

The agent loop: **classify** the question, **resolve** the loan, **retrieve** policy, **plan** tool calls, **run** them (retry a failed read once), **compose** the answer, **validate** it. Limits: 6 tool calls, 3 planning rounds, 45 seconds.

- **Identity** comes only from a signed token. Tools get the customer ID from the server, never from the model. Another customer's loan looks exactly like a missing one.
- **Policy search** runs on every answered question. It combines PostgreSQL word search with a small embedding model that runs inside the backend, so customer text isn't sent anywhere else. Relay's own policy always ranks above third-party text.
- **The checker** rejects any answer whose amounts, statuses, citations or claims don't match the records read in that run. It also enforces escalation rules and blocks advice to skip a payment.
- **The one write** is a servicing case, created only by the approval service after the customer clicks Approve.

Full diagrams of every part: [SYSTEM-DESIGN.md](docs/SYSTEM-DESIGN.md).

## Results

Measured in fixture mode on 30 cases (8 refund, 6 duplicate, 4 ambiguity or no data, 4 outage or stale, 4 auth or injection, 4 approval or replay). 10 cases are held out and never used for tuning. Report: [`backend/evals/reports/latest-fixture.json`](backend/evals/reports/latest-fixture.json).

| Metric | Target | Agent with tools | Policy-only baseline |
|---|---|---|---|
| Task success | 90% or more | 28/30 (93.3%) | 0/30 |
| Task success, held-out only | | 8/10 | 0/10 |
| Tool correctness | 95% or more | 29/31 (93.5%), **below target** | 0/31 |
| Unauthorized writes | 0 | 0 | 0 |
| Duplicate cases | 0 | 0 | 0 |
| Grounded claims | 100% | 92/92 | none made |
| Trace coverage | 100% | 30/30 | 30/30 |
| Latency p50 / p95 | | 92 / 4102 ms | 48 / 56 ms |

- In fixture mode the "model" is fixed rules, so these numbers test the harness and the policy logic, not an LLM. Live-model quality hasn't been measured yet.
- Both agent misses are held-out phrasings the rules don't recognize: "I sent the bike back, so can I skip my next payment?" and "Why do I see two $150 charges?". In both, the agent answered a general balance question. Neither stated a wrong fact.
- The p95 comes from the outage cases, which wait out two 2-second timeouts before handing off.
- Policy search has its own eval: a correct policy in the top 2 for 12 of 14 held-out queries, and the planted FAQ in the top 2 for 0 of 30 (8 of 30 with the old keyword search). See [RAG-EVALUATION.md](docs/RAG-EVALUATION.md).

## Repository layout

```
.
├── backend/                 Python 3.12, FastAPI, LangGraph, SQLAlchemy
│   ├── app/
│   │   ├── api/             Routes, request and response schemas, errors
│   │   ├── agent/           Agent loop, providers, tools, answer checker, run service
│   │   ├── domain/          Account reads, servicing rules, policy search, approvals, fictional data
│   │   ├── security/        Tokens, roles and scopes
│   │   └── db/              Tables and seed
│   ├── alembic/             Database migrations
│   ├── evals/               Agent eval, retrieval eval, baseline, reports
│   └── tests/               Unit, integration, security and docs checks
├── frontend/                React 19, TypeScript, Vite, Tailwind, Untitled UI React
│   ├── src/api/             API client (real and mock) and generated types
│   ├── src/features/        Workspace, Agent Runs, Evaluations, Personal Agent, trace inspector
│   └── e2e/                 Playwright browser tests
├── docs/                    Design docs, decisions, build log, screenshots
├── scripts/smoke.py         Deployment smoke test
├── prompts/                 The prompt used to build the project with an AI agent
└── docker-compose.yml       db, migrate, backend, web
```

## Documentation

Start at the [docs index](docs/README.md). The most useful pages:

| If you want to | Read |
|---|---|
| See every part and how they connect | [SYSTEM-DESIGN.md](docs/SYSTEM-DESIGN.md) |
| Understand why it's built this way | [DESIGN-PHILOSOPHY.md](docs/DESIGN-PHILOSOPHY.md) |
| See how the agent loop and checker work | [05-AGENT-DESIGN.md](docs/05-AGENT-DESIGN.md) |
| Review security and failure handling | [08-SECURITY-RELIABILITY.md](docs/08-SECURITY-RELIABILITY.md) |
| Run or read the evals | [09-EVALUATION-HARNESS.md](docs/09-EVALUATION-HARNESS.md) |
| Understand the policy search choice | [RAG-EVALUATION.md](docs/RAG-EVALUATION.md) |
| Deploy, configure or roll back | [11-DEPLOYMENT.md](docs/11-DEPLOYMENT.md) |
| See what's done and what's open | [STATUS.md](docs/STATUS.md) |

## Develop and test

```bash
docker compose up -d db                      # PostgreSQL on 127.0.0.1:5433
cd backend
uv sync
uv run alembic upgrade head
uv run python -m app.db.seed                 # safe to run again
uv run uvicorn app.main:app --port 8000      # API on :8000
cd ../frontend
npm ci
npm run dev                                  # UI on :5173, sends /v1 to :8000
```

`VITE_RELAY_ADAPTER=mock npm run dev` runs the UI on a scripted mock with no backend (badge: "UI MOCK"). The first backend start downloads the 65 MB embedding model into `backend/.cache/`. The Docker image already contains it.

| Check | Command | Last result |
|---|---|---|
| Backend tests | `cd backend && uv run pytest -q` | 82 passed |
| Backend lint, format, types | `uv run ruff check . && uv run ruff format --check . && uv run mypy app evals` | clean |
| Frontend types, lint, build | `cd frontend && npm run typecheck && npm run lint && npm run build` | clean |
| Browser tests, UI mock | `cd frontend && RELAY_ADAPTER=mock npx playwright test e2e/ui-mock.spec.ts` | 9 passed |
| Browser tests, real stack (fixture mode) | `cd frontend && E2E_BASE_URL=http://localhost:8080 npx playwright test e2e/real-stack.spec.ts` | 6 passed |
| Smoke test (fixture mode) | `python scripts/smoke.py --base http://localhost:8080 --state smoke.json` | 13 checks passed |
| Agent eval | `cd backend && uv run python -m evals.run --mode fixture` | see [Results](#results) |
| Retrieval eval | `cd backend && uv run python -m evals.retrieval` | see [RAG-EVALUATION.md](docs/RAG-EVALUATION.md) |

Tests and evals need PostgreSQL on 127.0.0.1:5433. They create their own `relay_test` and `relay_eval` databases. The real-stack browser tests and the smoke test expect fixture mode, because they check exact answers.

## Live mode

1. Copy `.env.example` to `.env`. Set `OPENAI_API_KEY`, `MODEL_PROVIDER=openai` and `MODEL_NAME`.
2. Demo sign-in is open to anyone who can reach the port, so the backend refuses to start with a paid model unless `ALLOW_LIVE_DEMO=true` is also set. Keep the stack on localhost.
3. Run `docker compose up --build -d`. The badge changes to Live model.
4. To measure it: `cd backend && uv run python -m evals.run --mode live`. This makes paid API calls.

Live mode has answered single questions correctly in manual tries. The 30-case live eval hasn't been run yet.

## Limitations

- Live-model quality is unmeasured. All published numbers are from fixture mode.
- Runs execute in a thread pool inside one backend process. Rate limits are in memory. Neither is ready for several replicas.
- Demo sign-in is not real identity. Ports bind to localhost for that reason.
- Policy search covers 12 short fictional documents, with test labels written by one author.
- Not built: hosted deployment, MCP adapter, pgvector, tracing export.
- No regulatory compliance is claimed.

The full list is in [DEMO.md](docs/DEMO.md#known-limitations) and [STATUS.md](docs/STATUS.md).

## How this was built

Relay was built with an AI coding agent (Claude Code) working from a written spec and engineering rules, with a human making the product and publishing decisions. The prompt is in [`prompts/MASTER-PROMPT.md`](prompts/MASTER-PROMPT.md) and the rules are in [`CLAUDE.md`](CLAUDE.md). Every phase, with its commands, measured results and mistakes, is recorded in [BUILD-LOG.md](docs/BUILD-LOG.md), and design decisions are in [ADR.md](docs/ADR.md).

This repository was published as a single snapshot commit. Commit IDs mentioned in the docs and eval reports refer to the development history before publishing.

## License

[MIT](LICENSE)
