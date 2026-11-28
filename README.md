# Relay

**An AI customer-servicing agent that proves its answers.** It reads the customer's own records, cites every fact, checks the answer in code before showing it, and hands off to a person when it can't prove something.

![License: MIT](https://img.shields.io/badge/license-MIT-blue)
![Python 3.12](https://img.shields.io/badge/python-3.12-3776ab)
![FastAPI](https://img.shields.io/badge/FastAPI-0.165-009688)
![LangGraph](https://img.shields.io/badge/LangGraph-1.2-1c3c3c)
![React 19](https://img.shields.io/badge/React-19-61dafb)
![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-336791)

> Independent demo with fictional data. No real customers, no real money, no connection to any company. Nothing in Relay can change an account.

![A customer asks why a payment is still due after a return. Relay answers with numbered citations, a refund overview, the next payment and the loan, and an account panel lists only the records it read.](docs/screenshots/after/desktop-refund-answer.png)

## The pitch

A customer of a fictional installment-loan company asks: *"I returned my bike but I still have a payment due. Why?"*

Relay answers: *"Your $600.00 refund on loan L1 is still pending. A pending refund does not change your payment schedule. Your next installment of $150.00 is still due Dec 5."* Every fact links to the record it came from.

What makes it different:

- **The model suggests, code decides.** The LLM picks tools and drafts text. Code checks every amount, status and citation against the records read in that run, and is the only thing that can write.
- **Safe failure, never a guess.** A timeout, a bad model reply or a failed check becomes a clear handoff to a person.
- **One write, made safe twice.** Opening a servicing case needs the customer's explicit approval. The approval is locked, hash-checked and time-limited, and the database refuses a duplicate. Tested with 10 concurrent approvals.
- **Untrusted text stays data.** A planted merchant FAQ tries to make the agent lie. Hybrid search ranks it below real policy, and the checker blocks its claims.
- **Every step is traced.** Each tool call, with inputs, outputs and timing, is saved before it's shown.
- **Honest evals.** Counts out of totals, held-out cases, and the one target that isn't met.

It also handles possible duplicate charges, ambiguous loans, outages, cross-customer lookups and prompt injection. A customer can hand their own AI agent a short-lived, read-only token.

## Quick start

Needs Docker with Compose v2.

```bash
git clone https://github.com/dmeng-open/relay-servicing-agent.git
cd relay-servicing-agent
docker compose up --build
```

Open http://localhost:8080, pick a scenario and click **Send**. It runs in **fixture mode** by default: fixed rules stand in for the model so results repeat exactly and no API key is needed. Everything else is real (database, search, tools, checks, approvals, traces). To use a real OpenAI model, see [Live mode](#live-mode).

## How it works

```mermaid
flowchart LR
    UI["React app"] --> API["FastAPI: auth and ownership"]
    PA["Customer's personal agent"] --> API
    API --> LOOP["Agent loop (LangGraph)"]
    LOOP --> SEARCH["Hybrid policy search"]
    LOOP --> TOOLS["Six read-only tools"]
    LOOP --> MODEL["Model: fixed rules or OpenAI"]
    LOOP --> CHECK["Answer checker"]
    API --> APPROVE["Approval service: the only write"]
    SEARCH --> DB[("PostgreSQL")]
    TOOLS --> DB
    APPROVE --> DB
```

The loop: **classify → resolve loan → retrieve policy → plan → run tools → compose → validate**, within 6 tool calls, 3 planning rounds and 45 seconds. Identity comes only from a signed token, and another customer's loan looks exactly like a missing one. Policy search combines PostgreSQL full-text search with a local embedding model, so customer text never leaves the backend.

Full design: [SYSTEM-DESIGN.md](docs/SYSTEM-DESIGN.md) · Reasoning and trade-offs: [DESIGN-PHILOSOPHY.md](docs/DESIGN-PHILOSOPHY.md)

## Results

30 cases in fixture mode, 10 held out. Report: [`latest-fixture.json`](backend/evals/reports/latest-fixture.json).

| Metric | Target | Agent | Policy-only baseline |
|---|---|---|---|
| Task success | ≥ 90% | 28/30 (93.3%) | 0/30 |
| Tool correctness | ≥ 95% | 29/31 (93.5%), **below target** | 0/31 |
| Grounded claims | 100% | 92/92 | none made |
| Unauthorized writes / duplicate cases | 0 | 0 / 0 | 0 / 0 |

Fixture mode tests the harness and policy logic, not an LLM; live-model quality isn't measured yet. Both misses are held-out phrasings the rules don't recognize, and neither stated a wrong fact. Retrieval has its own eval: [RAG-EVALUATION.md](docs/RAG-EVALUATION.md).

## Screenshots

| | |
|---|---|
| ![Case confirmation after a repeat approval returned the same case](docs/screenshots/after/desktop-approval-replay.png) | ![Agent Runs with outcome filters, search and summary counts](docs/screenshots/after/desktop-operator-runs.png) |
| **Approval.** A repeat click returns the original case. | **Operator view.** Every run and its trace. |

More in [docs/screenshots/after/](docs/screenshots/after/).

## Live mode

1. Copy `.env.example` to `.env` and set `OPENAI_API_KEY`, `MODEL_PROVIDER=openai`, `MODEL_NAME`.
2. Set `ALLOW_LIVE_DEMO=true`. Demo sign-in is open, so the backend refuses a paid model without it. Keep the stack on localhost.
3. `docker compose up --build -d`. Measure with `cd backend && uv run python -m evals.run --mode live` (paid API calls).

## Limitations

- Live-model quality is unmeasured; published numbers are fixture mode.
- Single backend process with in-memory rate limits; not ready for replicas.
- Demo sign-in is not real identity.
- Policy corpus is 12 short fictional documents.

## More

- [DEVELOPMENT.md](docs/DEVELOPMENT.md) for local setup, tests and evals; [docs index](docs/README.md) for everything else
- [STATUS.md](docs/STATUS.md) for what's done and open
- [BUILD-LOG.md](docs/BUILD-LOG.md) and [ADR.md](docs/ADR.md) for how and why it was built (with an AI coding agent working from [`prompts/MASTER-PROMPT.md`](prompts/MASTER-PROMPT.md) and [`CLAUDE.md`](CLAUDE.md))

## License

[MIT](LICENSE)
