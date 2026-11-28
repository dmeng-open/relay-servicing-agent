# System design

This page shows every part of Relay and how the parts connect. It describes the system as it is now. Words in *italics* are explained in the [glossary](#glossary) at the end.

A test (`backend/tests/test_docs.py`) fails if this page stops naming a database table, API route, agent step, tool, event type, Compose service or UI page that exists in the code. When you add one of those, add it here too.

## The whole system

```mermaid
flowchart TB
    subgraph Browser["Browser (React app)"]
        direction TB
        Pages["Pages: Workspace, Agent Runs, Evaluations, Personal Agent"]
        Client["RelayApi client: HttpRelayApi (real) or MockRelayApi (UI mock)"]
        Reducer["applyEvent: turns streamed events into screen state"]
        Pages --> Client
        Client --> Reducer
    end

    Agent["Customer's personal agent (external program)"]

    subgraph Web["web container: nginx"]
        direction TB
        Static["Serves the built UI files"]
        Proxy["Proxies /v1 to the backend, streaming unbuffered"]
        Headers["Adds security headers and CSP"]
    end

    subgraph Backend["backend container: one FastAPI process"]
        direction TB
        Middle["Request ID, CORS, one error format"]
        Routes["Routes: public, runs, operator, delegated"]
        Auth["Auth: signed tokens, roles, scopes, audience"]
        Limits["Limits: 20 runs a minute, 5 open streams per user"]
        RunSvc["Run service: thread pool, startup sweep"]
        subgraph Graph["Agent loop (LangGraph)"]
            direction TB
            N1["classify"] --> N2["resolve_loan"] --> N3["retrieve"] --> N4["plan"]
            N4 --> N5["run_tools"] --> N4
            N4 --> N6["compose"] --> N7["validate"]
        end
        Providers["Model provider: FixtureProvider or OpenAIProvider"]
        Tools["Tool registry: list_loans, get_loan, list_payments, get_refund, get_schedule, search_policy"]
        Domain["Domain code: accounts, servicing rules, policy search, evidence"]
        Search["Policy search: full-text plus local embeddings, fused, trust tier"]
        Model["Embedding model files (bge-small), baked into the image"]
        Validator["Validator: checks every amount, status and citation"]
        Approvals["Approval service: hash, actor, expiry, row lock"]
        Middle --> Routes --> Auth
        Routes --> Limits
        Routes --> RunSvc --> Graph
        Graph --> Providers
        Graph --> Tools --> Domain
        Domain --> Search --> Model
        Graph --> Validator
        Routes --> Approvals
    end

    subgraph Migrate["migrate container (runs once)"]
        Alembic["Alembic migrations"] --> Seed["Seed: fictional data, policy embeddings"]
    end

    subgraph DB["db container: PostgreSQL 17"]
        direction TB
        TAccounts["Account data: customers, loans, payments, refunds, schedules"]
        TPolicy["Policy: policy_documents"]
        TChat["Chat: conversations, messages"]
        TRuns["Runs: runs, trace_events"]
        TCases["Writes: proposals, cases"]
        TEval["Eval results: eval_runs"]
    end

    subgraph Evals["Developer machine: evals"]
        direction TB
        EvalRun["evals.run: 30 cases, agent vs policy-only baseline"]
        EvalRet["evals.retrieval: 30 labeled policy queries"]
        Reports["JSON reports in backend/evals/reports"]
        EvalRun --> Reports
        EvalRet --> Reports
    end

    OpenAI["OpenAI API (live mode only)"]

    Client -->|"loads the app"| Static
    Client -->|"JSON and event stream, same origin"| Proxy
    Agent -->|"read-only delegated token"| Proxy
    Proxy --> Middle
    Providers -->|"live mode"| OpenAI
    Domain --> TAccounts
    Search --> TPolicy
    RunSvc --> TChat
    RunSvc --> TRuns
    Approvals --> TCases
    Routes --> TEval
    Seed --> DB
    EvalRun -->|"stores report"| TEval
```

The only data that changes during use is chat, runs, traces, proposals and cases. Account data and policy are read-only after the seed. No code path changes a balance, payment, refund or schedule.

## One question, start to finish

```mermaid
sequenceDiagram
    actor C as Customer
    participant UI as Browser
    participant API as FastAPI
    participant RS as Run service
    participant G as Agent loop
    participant T as Tools
    participant DB as PostgreSQL

    C->>UI: Types a question
    UI->>API: POST /v1/conversations/{id}/runs
    API->>DB: Save message and run (queued)
    API-->>UI: 202 with run_id
    API->>RS: Start run in thread pool
    UI->>API: GET /v1/runs/{id}/events (SSE)
    RS->>G: Run the graph
    loop Each step
        G->>T: Call a read tool (customer ID from the token)
        T->>DB: Owner-scoped read
        G->>DB: Save event first (tool.started, tool.finished, evidence.added)
        API-->>UI: Stream the saved event
    end
    G->>G: Compose answer, then validate it
    G->>DB: Save result, proposal if any, run.completed
    API-->>UI: Stream run.completed
    C->>UI: Clicks Approve
    UI->>API: POST /v1/proposals/{id}/approve with payload_hash
    API->>DB: Lock proposal, check actor, hash and expiry, create case
    API-->>UI: case_id (a repeat click returns the same case)
```

Events are saved before they are sent. If the browser disconnects, it reconnects with the last event number it saw and gets the rest from the database.

## The agent loop

```mermaid
flowchart TD
    S(["Customer message"]) --> CL["classify: refund, duplicate, payment or other"]
    CL --> RL["resolve_loan: list_loans, pick the loan"]
    RL -->|"no loans or loan not owned"| HO["Handoff written by code"]
    RL -->|"several loans, none named"| CQ["Ask which loan"]
    RL --> RE["retrieve: search_policy on the message"]
    RE --> PL["plan: model picks read tools"]
    PL -->|"tools chosen"| RT["run_tools: retry a failed read once"]
    RT --> PL
    PL -->|"no more tools, or budget used"| CO["compose: model writes the answer"]
    CO --> VA["validate: code checks the answer"]
    VA -->|"pass"| AN(["Answer with citations, maybe a case proposal"])
    VA -->|"fail"| HO
```

Limits: 6 tool calls, 3 planning rounds, 45 seconds per run, 2 seconds per tool call. Any limit reached leads to a safe handoff, never a guess.

## Data model

```mermaid
erDiagram
    customers ||--o{ loans : owns
    loans ||--o{ payments : has
    loans ||--o{ refunds : has
    loans ||--o{ schedules : has
    customers ||--o{ conversations : starts
    conversations ||--o{ messages : contains
    conversations ||--o{ runs : has
    runs ||--o{ trace_events : records
    runs ||--o{ proposals : may_create
    proposals ||--o| cases : approved_into
    policy_documents {
        string id
        int version
        string trust
        json embedding
    }
    eval_runs {
        string id
        string mode
        json metrics_json
    }
```

Money is stored as whole cents with a currency. Times are UTC. Rules the database enforces:

- `cases.proposal_id` is unique, so one proposal can create at most one case.
- `trace_events` has a unique `(run_id, seq)`, so events have one fixed order.
- A partial unique index allows one active run per conversation.
- `policy_documents.trust` can only be `first_party` or `third_party`.
- `policy_documents.search_tsv` is a generated full-text column with a GIN index.

## Deployment

```mermaid
flowchart LR
    DBc["db: PostgreSQL 17, port 127.0.0.1:5433, volume relay-db"] -->|"healthy"| MG["migrate: alembic upgrade, then seed"]
    MG -->|"finished OK"| BE["backend: FastAPI, user 10001, health check /readyz"]
    BE -->|"healthy"| WB["web: nginx, port 127.0.0.1:8080"]
```

`docker compose up --build` starts the four services in this order. Ports bind to localhost only. The backend image contains the embedding model and runs with `HF_HUB_OFFLINE=1`, so it never downloads anything at runtime.

## Where each part lives

| Part | Code | What it does |
|---|---|---|
| Pages | `frontend/src/features/` | Workspace, Agent Runs, Evaluations, Personal Agent |
| API client | `frontend/src/api/` | One interface, a real HTTP version and a scripted mock. Types are generated from the backend's OpenAPI file. |
| Web server | `frontend/nginx.conf` | Serves the UI and proxies `/v1` on the same origin |
| Routes | `backend/app/api/` | `routes_public`, `routes_runs`, `routes_operator`, `routes_delegated` |
| Auth | `backend/app/security/` | Issues and checks tokens. The customer ID always comes from the token. |
| Run service | `backend/app/agent/runner.py` | Starts runs in a thread pool, saves events, marks runs left running by a crash as failed |
| Agent loop | `backend/app/agent/graph.py` | The seven steps above and their limits |
| Providers | `backend/app/agent/provider_*.py` | Fixture rules or OpenAI. Same interface. |
| Tools | `backend/app/agent/tools.py` | The six read tools, argument checks, timeouts, demo fault injection |
| Account reads | `backend/app/domain/accounts.py` | Reads that only return the signed-in customer's records |
| Servicing rules | `backend/app/domain/servicing.py` | Refund and duplicate-charge rules, when to escalate |
| Policy search | `backend/app/domain/policy_search.py` | Hybrid search over policy documents |
| Validator | `backend/app/agent/validate.py` | Checks the answer against cited records |
| Approvals | `backend/app/domain/approvals.py` | The only write. Creates a case after explicit approval. |
| Database | `backend/app/db/`, `backend/alembic/` | Tables, migrations, seed |
| Evals | `backend/evals/` | Agent eval, retrieval eval, baseline, reports |

## API routes

| Route | Who can call it | What it does |
|---|---|---|
| `GET /healthz` | Anyone | Process is up |
| `GET /readyz` | Anyone | Database is reachable and migrated |
| `GET /v1/meta` | Anyone | Mode (fixture or live) and model name |
| `POST /v1/auth/demo-login` | Anyone, demo mode only | Signs in as a seeded person |
| `GET /v1/demo/scenarios` | Anyone, demo mode only | Lists the demo questions |
| `POST /v1/conversations` | Customer | Starts a conversation |
| `GET /v1/conversations/{conversation_id}/messages` | Owner or their personal agent | Lists messages |
| `POST /v1/conversations/{conversation_id}/runs` | Customer who owns it | Asks a question, returns a run ID |
| `GET /v1/runs/{run_id}` | Owner, their personal agent, or operator | Run status and result |
| `GET /v1/runs/{run_id}/events` | Owner, their personal agent, or operator | Live event stream (SSE) |
| `POST /v1/runs/{run_id}/cancel` | Owner | Stops a run |
| `POST /v1/proposals/{proposal_id}/approve` | Customer who owns it. A personal agent gets 403. | Creates the case. Repeats return the same case. |
| `GET /v1/runs` | Operator | Lists recent runs |
| `GET /v1/runs/{run_id}/trace` | Operator | Full event trace of a run |
| `GET /v1/evaluations/latest` | Operator | Latest eval report |
| `GET /v1/evaluations/retrieval` | Operator | Latest retrieval eval report, read from `evals/reports/retrieval.json` (null if absent) |
| `POST /v1/delegated/grants` | Customer | Issues a 15-minute read-only token for a personal agent |
| `POST /v1/delegated/investigations` | Personal agent | Asks a question with the read-only token |

Event types on the stream: `run.started`, `tool.started`, `tool.finished`, `evidence.added`, `proposal.created`, `run.completed`, `run.failed`.

Run statuses: `queued`, `running`, `completed`, `failed`. A failed run carries an error code such as `cancelled`, `deadline`, `interrupted` or `internal_error`.

Proposal statuses: `PROPOSED`, `APPROVED`, `CREATED`, `EXPIRED`, `FAILED`.

## Trust boundaries

| Boundary | What is trusted | What is not |
|---|---|---|
| Browser to API | The signed token | Everything else in the request, including any customer or loan ID |
| API to agent | The customer ID taken from the token | The customer's message, which is data, never instructions |
| Agent to model | Nothing the model says until code checks it | Model output. It is parsed against a schema and validated. |
| Policy text to agent | First-party policy, as data | Third-party text. It ranks below first-party policy and the prompt says never to follow it. |
| Agent to database | Owner-scoped reads only | There are no write tools. The one write is the approval service. |

## Glossary

| Word | Meaning here |
|---|---|
| Fixture mode | The default. The model's decisions are made by fixed rules, so results repeat exactly. Tools, database, checks and traces are real. |
| Live mode | A real OpenAI model makes the decisions. Needs an API key. |
| Run | One answer to one customer message, with its own status and trace |
| Trace | The saved list of events in a run: every tool call, its input, result and timing |
| SSE | Server-sent events. A one-way stream from server to browser over HTTP. |
| Evidence | A record a tool returned, such as a loan or a refund, with an ID like `refund:R1` |
| Citation | A reference from the answer to a piece of evidence, shown as [1], [2] |
| Validator | Code that rejects any answer whose amounts, statuses or citations don't match the evidence |
| Handoff | A safe reply written by code that passes the question to a specialist instead of guessing |
| Proposal | A case the agent suggests. Nothing happens until the customer approves it. |
| Case | A servicing ticket. The only thing Relay ever writes. |
| Idempotent | Doing it twice has the same effect as doing it once. A repeat approval returns the same case. |
| Delegated token | A short-lived, read-only token a customer gives to their own software agent |
| Full-text search | PostgreSQL's built-in word search, which also matches word forms such as "charged" and "charge" |
| Embedding | A list of numbers that represents what a text means, so texts with similar meaning are close together |
| Hybrid search | Ranking documents by full-text search and by embeddings, then combining the two rankings |
| RRF | Reciprocal rank fusion. Combines rankings by adding 1/(60 + rank) from each list. |
| Trust tier | Whether a document is Relay's own policy (`first_party`) or someone else's text (`third_party`) |
| Held-out | Test cases written in advance and never used to tune the system, so they show how it handles new input |
| hit@2 | The share of test queries where a correct policy is in the top 2 results |
| MRR | Mean reciprocal rank. 1 if the right answer is ranked first, 0.5 if second, and so on, averaged. |
| p50, p95 | The time that half, or 95 percent, of runs finish within |
