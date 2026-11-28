# Architecture decision records

Each record states the decision, the alternatives weighed, and why the decision won. A record that changes later gets a new entry that supersedes it. Old entries stay, marked with a status line.

In force today: ADR-001 to 005, 007, 008 and 010 to 016. Superseded: ADR-006 (by ADR-013) and ADR-009 (by ADR-016). The reasons behind these decisions, in one place, are in [DESIGN-PHILOSOPHY.md](DESIGN-PHILOSOPHY.md).

## ADR-001. One modular monolith process plus PostgreSQL

**Decision.** One FastAPI process holds the API, auth, agent runtime, tools, approval service, and evaluation storage. PostgreSQL is the only infrastructure. Modules live under `backend/app/{api,domain,agent,security,db}`.

**Alternatives.** Separate agent worker with a queue (Redis, Celery). Microservices per domain.

**Why.** docs/04 forbids Kafka, Redis, and Kubernetes. Runs last under 45 seconds, so an in-process background task is enough. A worker queue would add a second deployable and a broker for no user-visible gain.

## ADR-002. Run execution as an in-process task, SSE served from the database

**Decision.** `POST /runs` inserts a `queued` run and starts an asyncio task. The task appends each trace event to `trace_events` and commits before anything is emitted. The SSE endpoint reads `trace_events` where `seq > Last-Event-ID` and polls until the run is terminal. On startup, runs left in `queued` or `running` are marked `failed` with reason `interrupted`.

**Alternatives.** Push events through an in-memory pub/sub to SSE clients. Postgres LISTEN/NOTIFY.

**Why.** Reading from the table makes "persist before emit" true by construction. Reconnect works the same way as the first connect. Polling at 250 ms is cheap for a demo. LISTEN/NOTIFY would cut latency but adds a connection lifecycle to manage. The startup sweep keeps restarts idempotent: a crashed run never stays `running`.

## ADR-003. SSE read with fetch, not EventSource

**Decision.** The browser reads the SSE stream with `fetch` and a streaming body parser, sending the bearer token in the `Authorization` header.

**Alternatives.** `EventSource` with the token in the query string. Cookie session.

**Why.** `EventSource` cannot set headers, and tokens in URLs end up in proxy and server logs. docs/08 requires tokens to stay out of logs.

## ADR-004. Demo auth with server-issued HS256 tokens

**Decision.** `POST /v1/auth/demo-login` accepts a seeded principal ID only when `DEMO_MODE=true` and returns a short-lived JWT (PyJWT, HS256, `AUTH_SECRET`). Claims are `sub`, `role` (`customer`, `operator`, `delegate`), `scope` (`read`, `read write:approve`), `aud`, `exp`, and `cid` (customer ID for customer and delegate tokens). Delegate tokens are minted by an authenticated customer and carry `aud=relay-delegated`, scope `read`, and a 15-minute expiry.

**Alternatives.** OAuth provider (Keycloak). Opaque session table.

**Why.** docs/08 asks for seeded principals and signed short-lived tokens, explicitly not production identity. An external identity provider adds a container and setup for no demo value. Signed tokens keep the API stateless and testable.

## ADR-005. LangGraph `StateGraph` with a provider adapter, fixture and OpenAI

**Decision.** The agent is a real LangGraph `StateGraph` with nodes `classify`, `resolve_loan`, `clarify`, `plan`, `run_tools`, `compose`, `validate`, `finish`, and `handoff`. Every model-dependent decision goes through one `ModelProvider` interface with methods `classify`, `plan`, and `compose`. `FixtureProvider` answers those calls with deterministic rules. `OpenAIProvider` answers them with real OpenAI calls using tool calling and structured output. Tools, database reads, budgets, validation, and traces are the same code in both modes.

**Alternatives.** LangChain agent executor. A hand-written loop without LangGraph. Recorded model responses replayed as fixtures.

**Why.** docs/04 and docs/05 ask for a bounded LangGraph loop. Keeping the provider behind one interface makes fixture mode a real run of the graph, tools, and validator, so only the model decisions are scripted. Replaying recorded model output would look like live output and risk passing fixtures off as live, which the master prompt forbids. Every run stores `mode` and `model`, and the UI shows them.

## ADR-006. LangGraph checkpointer keyed by authorized conversation

**Status.** Superseded by ADR-013. No checkpointer is used.

**Decision.** Use `langgraph-checkpoint-postgres` with `thread_id = "{customer_id}:{conversation_id}"`, where both parts come from the authenticated principal and an ownership-checked conversation. If the installed adapter version is incompatible, fall back to building bounded history from the `messages` table and record the fallback here.

**Alternatives.** In-memory saver. History from `messages` only.

**Why.** docs/04 names checkpoint persistence. Deriving the thread from the server-side principal means a client can never load another customer's thread.

## ADR-007. Evidence and claims checked by code, not by the model

**Decision.** Every tool result carries `source_id`, `observed_at`, and `data`. The final answer is a typed object `{summary, evidence_refs, next_steps, uncertainty, proposal}`. A deterministic validator rejects the answer when an evidence ref was not returned by a tool in this run, when a money amount in the summary does not match an amount in cited evidence, or when a status word (posted, settled, pending, duplicate) contradicts cited evidence. A rejected answer becomes a handoff with the evidence that was gathered.

**Alternatives.** LLM self-check. LLM judge.

**Why.** docs/05 asks for structured deterministic checks. A model checking itself shares the failure it is meant to catch.

## ADR-008. Case creation only through a deterministic approval service

**Decision.** The model can only propose. A proposal row stores `actor_id`, `payload_json`, `payload_hash` (SHA-256 of canonical JSON), `expires_at` (15 minutes), and `status`. `POST /v1/proposals/{id}/approve` takes `{payload_hash}`, locks the proposal row with `SELECT ... FOR UPDATE`, checks actor, scope, hash and expiry, and inserts a case. `cases.proposal_id` is unique. A replay returns the existing case. An `IntegrityError` on insert is resolved by reading the existing case.

**Alternatives.** Idempotency-Key header table. Optimistic version column.

**Why.** The proposal already is the idempotency key, so a separate key table duplicates it. The row lock serializes concurrent approvals, and the unique constraint is the backstop if the lock is bypassed. Checking the hash binds approval to the exact payload the customer saw.

## ADR-009. Policy retrieval by keyword over versioned documents

**Status.** Superseded by ADR-016. Policy search is now hybrid and runs on every answer path.

**Decision.** `search_policy` ranks `policy_documents` by keyword overlap and returns the top results with their version. Retrieved text goes into prompts inside a delimited, labeled data block, and the fixture provider never reads instructions from it.

**Alternatives.** pgvector embeddings. Full-text search with `tsvector`.

**Why.** There are about six demo policy documents. Embeddings add an extension, a model call, and a cost for no measurable gain at this size. pgvector is P2 and is cut first.

## ADR-010. Frontend stack and contract check

**Decision.** React, Vite, TypeScript (strict), Tailwind, React Router. Phase 1 types are written by hand to match docs/07. After Phase 3, `openapi-typescript` generates `src/api/schema.ts` from the backend OpenAPI document, and `src/api/types.ts` is derived from it, so a backend rename fails `npm run typecheck`.

**Alternatives.** A component library (MUI, shadcn). Hand-maintained types forever.

**Why.** docs/02 asks for Tailwind and accessible components. The surface is small, so plain elements with focus styles stay simpler than a component kit. Generated types are the contract test docs/04 asks for.

## ADR-011. Failure injection through a demo fault registry

**Decision.** In `DEMO_MODE`, a code-level registry maps fixture loan IDs to injected faults, such as `get_refund` timing out for loan L5. The fault is part of the fixture world, so the API contract stays unchanged.

**Alternatives.** A request field or header that injects faults.

**Why.** A request-level switch is an attack surface if the demo is exposed. Tying faults to fixture data keeps scenarios deterministic and visible in the scenario selector.

## ADR-012. Evaluation harness inside the backend project

**Decision.** `backend/evals/` holds the dataset and runner. It is run with `uv run python -m evals.run --mode fixture` (or `--mode live`). It drives the real API in process against a freshly seeded `relay_eval` database, writes `backend/evals/reports/latest-<mode>.json`, and inserts an `eval_runs` row that `GET /v1/evaluations/latest` serves.

**Alternatives.** Top-level `evals/` with its own environment.

**Why.** Sharing the backend environment avoids a second dependency set, and calling the real API makes the eval measure what a user gets.

## ADR-013. Conversation memory from the messages table (supersedes ADR-006)

**Decision.** No LangGraph checkpointer. Each run builds a bounded history (last 6 messages) from the `messages` table of an ownership-checked conversation. The `langgraph-checkpoint-postgres` dependency was removed.

**Alternatives.** `PostgresSaver` keyed by `{customer_id}:{conversation_id}`, as ADR-006 planned.

**Why.** Writing out the state showed that a checkpointer merges each new turn's input into the previous turn's state. Every per-run field (tool budget, evidence, draft, validation) would need an explicit reset each turn, which is a bug source. Runs last seconds, so mid-run resume buys nothing. The durable record already exists in `runs`, `trace_events` and `messages`, and the conversation ownership check gives the same isolation the authorized thread key would.

## ADR-014. Fixed demo clock for staleness

**Decision.** When `DEMO_MODE=true`, refund staleness is judged against 2026-11-28T12:00Z, the date the fictional data is built around. Proposal expiry always uses the real clock.

**Alternatives.** Real time everywhere.

**Why.** With real time, the C1 "pending" refund would turn "stale" a month after seeding, and eval results would drift with the calendar. Expiry stays real because it protects approvals.

## ADR-015. Contract additions beyond docs/07

**Decision.** Added `GET /v1/meta`, `GET /v1/demo/scenarios` (demo only), `POST /v1/auth/demo-login` (demo only), `POST /v1/runs/{id}/cancel`, `GET /v1/runs` and `GET /v1/runs/{id}/trace` (operator only), and `POST /v1/delegated/grants`. Approve takes `{payload_hash}`. Conversation creation returns 201.

**Why.** The UI needs a mode label, a scenario list, sign-in, cancel and an operator trace view. Approval must bind to the exact payload the customer saw. Each addition keeps the docs/07 error shape and auth rules.

## ADR-016. Hybrid policy retrieval on every answer path

**Decision.** Policy search fuses Postgres full-text ranks with local embedding ranks (`BAAI/bge-small-en-v1.5` through fastembed, in-process) by reciprocal rank fusion, and ranks first-party policy ahead of third-party text. A `retrieve` graph node runs it on the customer's message before the model plans. The model may still call `search_policy` with its own query inside the 6-call budget. Embeddings are stored per policy row with the model name and scored in Python. The full evaluation is in [RAG-EVALUATION.md](RAG-EVALUATION.md).

**Alternatives.** Model-decided retrieval only (the previous design). Graph RAG. pgvector for vector storage. A hosted embedding API.

**Why.** Live, the model searched policy in 1 of 5 questions, so grounding depended on its choice. The keyword search let a planted third-party FAQ into the top 2 for 8 of 30 labeled queries. Graph RAG adds model-written index content that cannot be cited as a source record, for a 12-document corpus. pgvector would mean switching the database image from Alpine to a glibc build, which can change text collation on the existing volume, for no gain at this size. A hosted embedding API would send customer text to another party and break offline fixture runs.
