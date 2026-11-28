# Build log

This is a history. Each section records what was true when that phase ended, and earlier sections are not updated later. For the current state, read [STATUS.md](STATUS.md) and [SYSTEM-DESIGN.md](SYSTEM-DESIGN.md).

This repository was published as a single snapshot commit. Commit IDs mentioned in the docs and eval reports (such as `43f55a9` or `bad5fe7`) refer to the development history before publishing, which is not public.

One section per phase. Each section lists what works, the files changed, the core business logic in plain English, architecture changes, the commands run with their actual results, the gaps left, and the next step.

## Phase 0. Plan and architecture

**What works.** Nothing runs yet. The plan and the architecture decisions exist.

**Files.** `docs/EXECUTION-PLAN.md`, `docs/ADR.md`, `docs/BUILD-LOG.md`, `docs/STATUS.md`, `.gitignore`.

**Decisions.**
- Live model provider is OpenAI only, as docs/11 names. The user chose this.
- Local git repository with small commits per phase, never pushed. The user approved this.
- Python 3.12 instead of the system 3.14, for wheel availability of psycopg and LangGraph.
- Pstack routing. poteto-mode routed this work to the figure-it-out playbook because it is a large multi-part build reviewed after the fact. The multi-phase plan playbook assumes PRs and a remote, which this local repo does not have.
- Subagents. The user asked for few subagents and no Fable model. Multi-model panels and ten-lane swarms are replaced by one Opus reviewer at the auth and approval gates.

**Commands and results.**
- `docker --version` gave 29.6.1, `docker compose version` gave v5.3.0, `node --version` gave v24.22.0, `uv --version` gave 0.12.23, `py -0` listed CPython 3.12.15 and 3.14.7.
- Credential check printed only presence. `OPENAI_API_KEY` is unset, so live mode is blocked.

**Gaps.** Live-model validation is blocked until a key is supplied in `.env`.

**Next step.** Phase 1, the UI on a typed mock adapter.

## Phase 1. UI on a typed mock adapter

**What works.** A React app with four pages (Workspace, Agent Runs, Evaluations, Personal Agent) runs on a scripted mock adapter. A purple "UI MOCK · scripted data, no backend" badge labels every page. The Workspace covers the refund, duplicate, ambiguity, no-loans and outage scenarios. It shows streaming, cancel, retry, error and empty states, numbered citations, evidence cards, an approval card with the exact payload, and a trace inspector. The inspector collapses on desktop and becomes a drawer on mobile.

**Files.** `frontend/` (Vite 8, React 19, TypeScript 7 strict, Tailwind 4, React Router 7, oxlint, Playwright 1.65). Main modules:
- `src/api/types.ts` holds the docs/07 contract as types. `RunEvent` is a union keyed by `type`, so each event carries exactly the fields its type allows.
- `src/api/client.ts` defines `RelayApi`, the one interface every adapter implements.
- `src/api/mock.ts` is the scripted adapter. It is the only place mock data exists.
- `src/features/workspace/runState.ts` folds events into a `RunView`. It ignores events whose `seq` it has already seen, which makes reconnects safe.
- `src/features/workspace/useConversation.ts` starts runs, follows the event stream, reconnects up to three times from the last `seq`, and tracks approvals.
- `e2e/ui-mock.spec.ts` is the Phase 1 browser gate.

**Business logic in plain English.** The UI never computes money or status. It shows what the events say. A run's state is the result of replaying its events in order, so a dropped connection resumes from the last event number seen. The approval card states that approving creates a case only and moves no money. A repeat approval shows "Already created" with the original case ID.

**Architecture changes.** Contract additions not in docs/07, recorded here and to be implemented by the backend: `GET /v1/meta` (mode label), `GET /v1/demo/scenarios`, `POST /v1/auth/demo-login`, `POST /v1/runs/{id}/cancel`, `GET /v1/runs` and `GET /v1/runs/{id}/trace` for operators, `POST /v1/delegated/grants`. The approve body carries `payload_hash` (ADR-008).

**Commands and results.**
- `npm run typecheck` exit 0. `npm run lint` (oxlint) exit 0 with no warnings, after fixing setState-in-effect and `Date.now()` in render.
- `npm run build` built 303.89 kB JS (94.62 kB gzip).
- `RELAY_ADAPTER=mock npx playwright test` gave 6 passed: refund journey with approve and replay, ambiguity and outage, inspector collapse, mobile drawer and menu at 390px, operator pages and delegated 403, keyboard skip link and focus outline.
- Screenshots in `docs/screenshots/phase1/`. I opened `desktop-workspace-answer.png`, `desktop-workspace-refund.png`, `desktop-workspace-outage.png`, `desktop-personal-agent.png` and `mobile-workspace-refund.png`.

**Failures found and fixed.** The mobile screenshot showed the desktop-only "Hide trace" button, because the Button's base `inline-flex` class beat `hidden`. It is now wrapped in a `hidden lg:block` container. The mock's delegated token was first a customer token and could approve. It now carries read-only scope.

**Gaps.** Everything shown is scripted. No backend exists yet.

**Next step.** Phase 2, the FastAPI backend, database, auth and typed tools.

## Phase 2. Backend foundation

**What works.** A FastAPI app with `/healthz`, `/readyz` (checks the migration version in the database), `/v1/meta`, `/v1/demo/scenarios` and `/v1/auth/demo-login`. PostgreSQL 17 runs in Compose. An Alembic migration creates every docs/06 table. An idempotent seed loads the fictional world. Read queries are scoped to the server-derived customer.

**Files.** `backend/app/config.py`, `app/db/{base,models,seed}.py`, `app/domain/{fixtures,evidence,accounts}.py`, `app/security/{tokens,deps}.py`, `app/api/{errors,schemas,routes_public}.py`, `app/main.py`, `alembic/`, `tests/{conftest,test_foundation}.py`, `docker-compose.yml` (db service).

**Business logic in plain English.**
- All money is integer cents with a currency. All times are UTC.
- The world is C1 to C8 plus operator OP1. C1 has a $600 pending refund on a loan with $450 outstanding and $150 due Dec 5. C2 has one settled and one pending $150 payment. C3 has no loans. C4 has two loans. C5's refund lookup is wired to time out. C6 has two settled $200 charges. C7's refund has been pending since September. C8's refund has posted. One policy document contains a planted prompt injection.
- Every read takes the customer ID from the verified token, never from the request. Asking for a loan that belongs to someone else gives the same "not found" as asking for one that does not exist, so a caller cannot probe which loans exist.
- Tokens are HS256 JWTs with role, customer ID, scope, audience and expiry. A token's scopes are cut down to what its role allows, so a forged "approve" scope on a delegate token is ignored.
- Every error is `{code, message, request_id}`, and the request ID matches the `x-request-id` header.

**Architecture changes.** The database URL uses `127.0.0.1` and `connect_timeout=5` (see failures). The seed upserts rows, so reruns converge on the same world.

**Commands and results.**
- `uv run alembic upgrade head`, then `downgrade base`, then `upgrade head`. All three succeeded and left 13 tables plus `alembic_version`.
- `uv run python -m app.db.seed` twice printed the same counts both times: customers 8, loans 8, payments 10, refunds 5, schedules 12, policy_documents 6.
- `uv run pytest -q` gave 15 passed. The suite covers health, readiness, structured errors, 422, idempotent seed, token round trip, expired, wrong audience, tampered signature, scope clamping, owner-scoped reads, and policy ranking.
- `uv run ruff check .` passed, `uv run ruff format --check .` passed, `uv run mypy app` (strict) found no issues in 19 files.

**Failures found and fixed.** `alembic upgrade` hung with no database session open. A stack dump showed it waiting in psycopg's connect. A direct test showed `localhost` took 5.06 s (an IPv6 `::1` attempt before falling back), while `127.0.0.1` took 0.02 s. Without a timeout the attempt waited indefinitely. The fix is to use `127.0.0.1` and `connect_timeout=5`.

**Gaps.** `test_missing_bearer_is_401` accepts 404 until `/v1/runs` exists. Tighten it in Phase 3.

**Next step.** Phase 3, the agent graph, provider adapter, run service with SSE, and the real UI adapter.

## Phases 3 to 5. Agent slice, duplicate payments, approval, delegated agent

**What works.** The browser UI talks to the real backend. A question starts a run that executes a real LangGraph graph. The graph calls allowlisted read tools against PostgreSQL, streams events over SSE, validates the answer with code, and can propose a case. The customer approves the proposal with an explicit click, and approval is idempotent under concurrent replay. A personal agent with a read-only delegated token can investigate but cannot approve. The UI shows "FIXTURE MODE · deterministic, no LLM" because no OpenAI key is configured.

**Files.**
- `backend/app/agent/state.py` holds the agent types (Classification, ToolCall, Draft with structured Claims, Validation, AgentState).
- `backend/app/agent/tools.py` holds the tool registry with an allowlist, argument checks, a real thread timeout, and demo faults.
- `backend/app/agent/graph.py` is the LangGraph graph: classify, resolve_loan, plan, run_tools, compose, validate. It also builds the code-written handoff answer.
- `backend/app/agent/validate.py` holds the deterministic claim checks.
- `backend/app/agent/provider.py` defines the Provider interface. `provider_fixture.py` holds the deterministic rules. `provider_openai.py` makes real OpenAI calls and is not yet exercised.
- `backend/app/agent/runner.py` handles the run lifecycle, the event log, history, and startup reconciliation.
- `backend/app/domain/servicing.py` holds the demo policy as pure functions. `approvals.py` holds the proposal lifecycle.
- `backend/app/api/routes_runs.py`, `routes_operator.py` and `routes_delegated.py` hold the routes. `export_openapi.py` exports the contract.
- Second migration `3c1d15c74f82` adds `runs.validation_json`.
- `frontend/src/api/http.ts` is the real adapter with a fetch SSE reader. `schema.ts` and `openapi.json` are generated. `types.ts` now aliases the generated schema.
- Tests: `backend/tests/test_agent.py`, `test_approvals.py`, `test_contract.py`, `helpers.py`. `frontend/e2e/real-stack.spec.ts`.

**Business logic in plain English.**
- **Who is asking.** The customer always comes from the verified token. The model never sees or chooses an identity.
- **Which loan.** The graph lists the customer's loans first. One loan is selected automatically. With two or more, the agent asks which one, and the next message in the same conversation answers it. If the customer names a loan they do not own, the tool call is denied and the answer reveals nothing about it.
- **Reading records.** The model, or the fixture rules in fixture mode, may only choose from six read tools. A run gets at most 6 tool calls, 3 planning rounds and 45 seconds. A timed-out or failed read is retried once if budget remains.
- **Refunds.** A pending refund does not change the schedule, so the payment is still due. A posted refund lowers the balance. A refund pending more than 30 days, conflicting refund records, or a refund system that cannot be reached all lead to a handoff with a case proposal.
- **Duplicate payments.** A pending charge next to a settled one is never called a duplicate. Two settled charges of the same amount within 3 days lead to a handoff with a case proposal.
- **Checking the answer.** Before an answer is shown, code checks it. Every cited source must have been returned in this run. Every structured claim must equal the record's field. Every dollar amount in the text must match a cited record. "Posted" and "settled" must be backed by a cited record unless negated. "Duplicate" must be backed by two matching settled charges unless negated. Advice to skip a payment is rejected. Policy escalations are enforced even if the model ignores them. Any failure replaces the answer with a handoff written by code that states no amounts.
- **Creating a case.** The model only proposes. The proposal stores the exact payload, its SHA-256 hash, the customer as actor, and a 15-minute expiry. Approval locks the proposal row and checks actor, hash and expiry. It then inserts a case whose `proposal_id` is unique. A repeat approval, even after expiry, returns the original case with `replayed: true`. No money or loan data is ever changed.
- **Delegated agent.** A customer can mint a 15-minute token with scope `read` and audience `relay-delegated`. That token can start investigations and read its own customer's runs. It is rejected by customer, operator and approval routes.

**Architecture changes.** ADR-013 (history from `messages`, checkpointer removed), ADR-014 (fixed demo clock), ADR-015 (contract additions).

**Commands and results.**
- `uv run pytest -q` gave 45 passed. Agent: 10 seeded scenarios, SSE order and resume via `Last-Event-ID`, malformed model output, fabricated claims, cancel, auth boundaries, input cap. Approvals: replay, 10 concurrent HTTP approvals, domain race on 10 separate sessions, wrong customer 404, operator 403, hash mismatch 409, expiry 409, replay after expiry, delegated 403. Contract: OpenAPI drift check and route coverage.
- `uv run ruff check .`, `ruff format --check .` and `mypy app` (strict, 33 files) were all clean.
- Mutation checks on the race test. Removing only the row lock still passed, as designed, because the unique constraint plus IntegrityError recovery is the backstop. Removing both made the test fail with `assert 9 == 10`.
- Contract check. Renaming `next_steps` in the backend, then `npm run gen:api` and `npm run typecheck`, failed with TS2353 in `mock.ts`. Restored and clean.
- `npx playwright test e2e/real-stack.spec.ts` against uvicorn on the dev DB gave 5 passed. `RELAY_ADAPTER=mock npx playwright test e2e/ui-mock.spec.ts` gave 6 passed.
- Screenshots in `docs/screenshots/phase3/`. I opened `desktop-approval-replay.png`, `desktop-refund-answer.png` and `mobile-refund-answer.png`.
- A printout of every scenario's real answer, read by hand, matched the seeded records.

**Failures found and fixed.**
- The HTTP-level concurrency test could be serialized by TestClient. I added a domain-level race with a barrier and separate sessions.
- That test first failed because its setup helper found no run when run alone. It now creates its own run row.
- `openapi-typescript` requires TypeScript 5 as a peer, and the app uses TypeScript 7. The generator now runs through `npx` pinned to 7.13.0, isolated from the app's TypeScript.
- The UI showed uncited records, and citations were numbered out of order. It now shows cited records in citation order plus a count of the others.
- The mobile button read "Showing trace" while the drawer was closed. The label is now constant with `aria-pressed`.

**Gaps.**
- The live OpenAI path is written but never executed, because no key is configured. It is BLOCKED, not verified.
- Run execution uses an in-process thread pool, so a crash mid-run marks the run `interrupted` on restart rather than resuming it.

**Next step.** Phase 6, the evaluation dataset and harness, policy-only baseline, and the Evaluations page on real data.

## Phase 6. Evaluation harness and hardening

**What works.** `uv run python -m evals.run --mode fixture` runs 30 cases against the tool-enabled agent (through the real HTTP API) and a policy-only baseline (same graph and validator, account tools off). It runs in a freshly migrated `relay_eval` database. It writes `backend/evals/reports/latest-fixture.json` and stores the report in `eval_runs`, which the Evaluations page shows. `--mode live` without a key exits with "BLOCKED" and writes nothing.

**Files.** `backend/evals/{dataset.jsonl,run.py,baseline.py}`, `backend/tests/test_hardening.py`, `frontend/src/features/evals/EvaluationsPage.tsx`. The schema gained `held_out_task_success`, `notes`, a per-system `model`, and a per-failure `split`.

**Business logic in plain English.** A case passes only if every check passes: outcome, expected phrases, forbidden phrases, cited evidence, required tools, no disallowed tools, proposal expectation, and the number of cases created. Approval cases also approve once, three times in sequence, eight times concurrently, or as a delegate. Metrics report numerator and denominator.

**Commands and results.** The fixture eval at `43f55a9`: agent 28/30 (held-out 8/10), tools 29/31, 0 unauthorized writes, 0 duplicate cases, grounded 92/92, traces 30/30, p50/p95 131/4215 ms. Baseline 0/30. The numbers were stable across four runs.

**Failures found and fixed.**
- Baseline p50 latency was -46 ms. `started_at` came from the Postgres container clock and `finished_at` from the host clock. Both now come from Python. The agent p50 fell from 463 to about 115 ms once the skew was gone.
- All 60 eval runs were labeled `fixture-rules-v1`, including baseline runs. `RunService.execute` now records the provider that actually ran. Covered by `test_run_row_records_the_provider_that_actually_ran`.
- The rate-limit test assumed an empty window, but an earlier test had spent a slot. It now asserts the rule, at most `limit` accepted and then 429.
- The contract drift test caught the eval schema change before the frontend was regenerated.

**Gaps.** R08 and D02 (held out) fail on keyword classification. By the held-out rule they were not tuned.

## Phase 7. Local deployment, independent review, handoff

**What works.** `docker compose up --build` starts db, then migrate (Alembic plus seed), then backend (non-root uid 10001, healthcheck on `/readyz`), then web (nginx-unprivileged uid 101) on 127.0.0.1:8080. The UI and API share one origin, with SSE proxied unbuffered. Security headers and a CSP are on every response.

**Files.** `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/nginx.conf`, `frontend/security-headers.conf`, `docker-compose.yml`, `.env.example`, `scripts/smoke.py`, `README.md`, `docs/RELEASE-CHECKLIST.md`, `docs/DEMO.md`. The third migration `d67427c736b9` adds a partial unique index.

**Independent review.** One Opus reviewer (`pstack:thermo-nuclear-review-subagent`) audited `backend/app`. You asked for few subagents and no Fable, so it replaced pstack's multi-model panel. It found no critical or high issues and confirmed that token, ownership, tool-scope and approval integrity are sound. All 8 findings were fixed with regression tests:
- **M1.** Amounts and status words in `next_steps` and `uncertainty` were unchecked. All customer-visible text is now validated, field lengths are capped, and `<` and `>` in prompt data are escaped so a message cannot close the `<data>` block.
- **M2.** "$500", "500 dollars", a negation in an earlier clause, and an unchecked "pending" were bypasses. All four now fail (`tests/test_validator.py`). Against the old validator, 6 of these 10 tests fail.
- **M3.** The sync SSE generator could exhaust the shared threadpool. It is now an async generator, with at most 5 open streams per principal.
- **L1.** A compose that finished after the deadline was accepted. It is now a deadline handoff.
- **L2.** A database error on the failure path could leave a run `running`. Close now runs in `finally`.
- **L3.** SSE read events before status. It now reads status first, so a terminal status always comes with its final event.
- **L4.** The default secret was accepted with `DEMO_MODE=false`, and a paid model was allowed behind open demo login. Both are refused at startup unless explicitly allowed (`ALLOW_LIVE_DEMO`).
- **L5.** Two runs could start in one conversation. A partial unique index now enforces one active run per conversation. Six concurrent creates give exactly one run.

**Commands and results.**
- Fresh project `relay-verify` (empty volume, ports 8081 and 5434): migrate ran 3 migrations and seeded. `scripts/smoke.py` passed all 13 checks. After `down` and `up`, the persistence checks passed with the same case ID. The real-stack Playwright suite passed 5 tests. The Evaluations test was excluded there because that database has no report.
- Demo project on :8080 at migration `d67427c736b9`: the real-stack Playwright suite passed 6 tests, including the Evaluations page matching the JSON report.
- Backend: 66 passed. ruff, format and mypy (36 files) were clean. Frontend: typecheck, lint and build were clean, and the mock suite passed 6 tests.
- Secrets scan of tracked files found nothing.

**Failures found and fixed.**
- The backend image build failed because `uv init` had made the app a package with a missing module. pyproject is now `package = false`. That removed the build system, a dead script entry, and an author email copied from git config.
- The UI had no security headers, because nginx drops server-level `add_header` inside any location that sets its own. A snippet is now included in every location.

**Gaps.** Live mode is unverified. The author email remains in local history (see `docs/RELEASE-CHECKLIST.md`). P2 items (MCP, pgvector, hosted deploy) are cut.

**Next step.** Supply `OPENAI_API_KEY` to run `evals.run --mode live` and verify the live adapter. Decide whether to rewrite local history before any push.

## Phase 8. Hybrid policy retrieval

**What works.** Every answered message is grounded in policy before the model plans. `search_policy` ranks the 12 fictional policies by Postgres full-text and by a local embedding model, fuses the ranks, and returns first-party policy ahead of third-party text. Each policy card in the UI shows its source tier, keyword rank and meaning rank. Evaluation and recommendation: [RAG-EVALUATION.md](RAG-EVALUATION.md).

**Files.** `backend/app/domain/policy_search.py` (new; the keyword search in `accounts.py` was deleted), `backend/app/agent/graph.py` (`retrieve` node), migration `af1c042720cf`, `backend/app/db/seed.py`, `backend/app/domain/fixtures.py` (6 new policies, trust tiers), `backend/evals/retrieval.py` and `retrieval.jsonl`, `backend/tests/test_retrieval.py`, `backend/Dockerfile`, `frontend/src/features/workspace/EvidenceCard.tsx`, `frontend/src/api/mock.ts`.

**Business logic in plain English.** The customer's message is the search query. A document scores in two lists, one by shared words (title and tags count more than body) and one by meaning. Ranks from both lists are combined. Merchant-supplied text is never placed above the company's own policy. Only the newest version of each policy is searched. The model can search again if it needs a different policy.

**Commands and results.**
- `uv run python -m evals.retrieval` at `bad5fe7`. Held-out hit@2: keyword 11/14, full-text 13/14, embeddings 12/14, hybrid 12/14, shipped 12/14 with MRR 0.893. Dev hit@2 is 14/16 for every method. Merchant FAQ in the top 2: 8/30 before, 0/30 shipped.
- Before the one tuning change (tags added to embedded text, chosen from dev misses), embeddings scored held-out 11/14 and hybrid MRR 0.821. Dev results did not change.
- Fixture agent eval at `bad5fe7`: 28/30 (held-out 8/10), tools 29/31, grounded 92/92, 0 unauthorized writes, 0 duplicate cases. Agent p50 159 ms (148 ms in the previous run), baseline 93 ms. Reports are stamped `-dirty` because the report files and screenshots were uncommitted when they ran. Code matched `bad5fe7`.
- Backend: 70 passed. ruff, format and mypy (38 files) clean. Frontend: typecheck, lint, build clean. Mock suite 6 passed.
- Fresh Compose project `relay-verify` in fixture mode: 4 migrations, 12 policies seeded with 384-dimension embeddings, smoke 13/13, persistence after restart passed, real-stack Playwright 5 passed (Evaluations excluded, no report in that database). Screenshots in `docs/screenshots/phase8/`.
- Demo stack on :8080 upgraded to `af1c042720cf` in live mode. No model calls were made to verify it.

**Failures found and fixed.**
- Latency. After the change, agent p50 rose to 204 to 212 ms, and the baseline rose about 50 ms with the same number of searches. ONNX Runtime worker threads spin after each call and compete for CPU. Pinning the model to one thread brought the agent to 148 ms and the baseline to 82 ms.
- Image size. The backend image reached 1.3 GB. About 340 MB was uv's download cache left in the image, as it had been before. `uv sync --no-cache` brought it to 893 MB (637 MB before this phase).
- The UI mock suite overwrote the Phase 1 screenshots. They were restored from git.

**Gaps.** The paid live eval was not run before or after the change (permission was not granted for paid calls in this session). Queries and labels are synthetic and from one author. Two dev and two held-out queries still miss for every method.

**Next step.** Run `evals.run --mode live` to measure the live agent with always-on retrieval, then decide on prompt changes.

## Phase 9. Docs brought in line with the app

**What changed.** Every current-state doc was checked against the code and rewritten in plain language: README, docs 00 to 13, DEMO, STATUS, RELEASE-CHECKLIST and RAG-EVALUATION. History docs (this log, EXECUTION-PLAN, ADR) were not rewritten. They gained a note pointing to the current state, and ADR-006 and ADR-009 now say they are superseded.

**New docs.** [SYSTEM-DESIGN.md](SYSTEM-DESIGN.md) has one diagram of every part, plus views of a request, the agent loop, the data model and deployment, a route table, trust boundaries and a glossary. [DESIGN-PHILOSOPHY.md](DESIGN-PHILOSOPHY.md) explains 12 principles and the tradeoffs behind them.

**Keeping the design doc current.** `backend/tests/test_docs.py` reads the real tables, routes, graph steps, tools, event types, run and proposal statuses, Compose services and UI pages from the code, and fails if SYSTEM-DESIGN.md stops naming any of them. Removing `eval_runs` from the doc made it fail, as intended.

**Errors found in the old docs and fixed.**
- docs/04 still planned a LangGraph checkpointer. docs/06 listed the original columns only. docs/07 lacked six routes and the real error codes.
- The README said a delegated token could reach no other route. It can read its own runs, events and messages. Only approval and operator routes are closed to it.
- docs/03 implied the `FAILED` proposal status was used. No code sets it.
- The README's real-stack browser test result assumed fixture mode on :8080, which is now in live mode.

**Commands and results.** Backend 79 passed (70 plus 9 doc checks). All 8 Mermaid diagrams render (checked in headless Chromium with Mermaid 11). All relative links and section anchors resolve. No long dashes in the rewritten docs. Secrets scan of tracked files found nothing.

**Failure.** The first docs commit (`b907931`) went in while `test_docs.py` failed lint (two lines over 120 characters), because a shell chain stopped before the log update but the commit line still ran. The follow-up commit fixes the lint and adds this entry.

**Next step.** Unchanged: run the live eval when paid calls are approved.

## Phase 10. UI transformation: audit and design (T0)

This phase starts the move of the frontend to the Untitled UI React design system. The backend, agent and retrieval stay as they are.

**What was done.** Read the code, ran everything, and captured the "before" state. [UI-UX-AUDIT.md](UI-UX-AUDIT.md) lists the current architecture, the hybrid search as implemented, 17 UX problems, the component inventory and the protected capabilities. [DESIGN.md](DESIGN.md) compares three layouts and picks a focused conversation with on-demand context. [UI-MIGRATION-PLAN.md](UI-MIGRATION-PLAN.md) maps every component and sets 15 tasks with acceptance checks.

**Environment.** PostgreSQL 16 from the cloud environment on port 5433 (its `relay` role uses the repo's local password). The session has live-model variables set (`MODEL_PROVIDER=openai`, `ALLOW_LIVE_DEMO`, `AUTH_SECRET`, a key). Test, eval and dev-server commands ran with those removed, so fixture mode was used and no paid calls were made.

**Commands and results (baseline).**
- `uv run pytest -q`: 79 passed. With the session's live variables left set, 2 config tests fail because they assert defaults.
- `ruff check`, `ruff format --check`, `mypy app evals`: clean.
- `npm run typecheck`, `lint`, `build`: clean.
- UI mock Playwright suite: 6 passed. Real-stack suite against the dev server and a fixture backend: 6 passed, after the fixture eval had stored a report.
- `evals.run --mode fixture`: agent 28/30, held out 8/10, tools 29/31, grounded 92/92, baseline 0/30. Same counts and failures as the committed report. Latency p50 / p95 64 / 4086 ms (committed: 150 / 4220).
- `evals.retrieval`: every count and MRR identical to the committed report. The regenerated file was reverted because only timestamps and latency differed.

**Changes.** `frontend/playwright.config.ts` takes an optional `PW_CHROMIUM` path, because this machine's preinstalled Chromium is a different build from the one the pinned Playwright downloads. `frontend/e2e/ui-mock.spec.ts` takes `SHOTS_DIR` like the real-stack suite. Screenshots in `docs/screenshots/before/`. `backend/evals/reports/latest-fixture.json` is the fresh fixture report.

**Decisions.**
- Install with the official Untitled UI CLI, after checking on a scratch copy that `init` on an existing Vite project changes only one import line and adds CSS files.
- Brand colour indigo, because teal is too close to the green "success" scale.
- One small read-only backend route to show the existing retrieval eval report. No retrieval code changes.
- Dark mode deferred (P2).

**Next step.** T1: install the foundation.

## Phase 11. UI transformation: build, review, regression and deployment (T1 to T15)

**What works.** Every page runs on Untitled UI React: the shell, the Customer Workspace, Agent Runs, Evaluations and Personal Agent. Details, the component list and before and after screenshots are in [UI-TRANSFORMATION-REPORT.md](UI-TRANSFORMATION-REPORT.md).

**Files.**
- Frontend: `src/app/Shell.tsx`, `src/app/context.ts`, `src/app/operator.ts`, `src/components/relay/*`, `src/features/financial/*` (new), `src/features/workspace/{WorkspacePage,Turn,Welcome,Composer,AccountPanel,useStickToBottom}.tsx`, `src/features/trace/{TraceTimeline,RetrievalInspector}.tsx`, `src/features/{runs,evals,delegate}/*`, `src/api/{client,http,mock,types}.ts`, `src/index.css`, `index.html`, `public/favicon.svg`, `scripts/unreachable.mjs`, all three e2e specs.
- Deleted: `components/ui.tsx`, `features/trace/TraceInspector.tsx`, `features/workspace/{TurnView,EvidenceCard,ApprovalCard}.tsx`.
- Untitled UI copies under `src/components/{base,application,foundations}` and `src/styles`, `src/utils`, `src/hooks`.
- Backend: `app/api/routes_operator.py` and `app/api/schemas.py` (one read-only route), `tests/test_retrieval_report.py`, `.dockerignore`.

**Core logic in plain English.**
- `records.ts` turns each record a tool returned into a typed refund, payment, schedule, loan or policy. If a field is missing or the wrong type, the record is shown as plain facts instead. Every figure on screen is a field of a record. The only figure computed in the browser is "balance remaining": the loan's balance shown against its original amount.
- Citation numbers follow the order sources appear on screen, so the chips and cards both read 1, 2, 3.
- Progress steps come from saved tool events. They are worded for customers, but every step was really recorded.
- The account panel only collects records already read in this conversation. It never fetches more.
- The Retrieval Inspector shows the query, the delivered policies and the keyword and meaning ranks the backend saved. The backend saves ranks only for the first search that returns a policy, so later searches say "not recorded".
- The new route serves `evals/reports/retrieval.json` to operators. It reads a file and does nothing else.

**Commands and results.** All are in the report's test table. In short: backend 82 passed, mock 9, real stack 6 (dev and deployed), viewport matrix 5, smoke 13/13. The fixture eval and the retrieval eval match the baseline exactly.

**Failures found and fixed.**
- Untitled UI's slide-out spread `className` onto the full-screen overlay, which pinned the panel to the left. Found in a screenshot and fixed in Relay's copy.
- Untitled UI's table ignored `size="sm"`, and its native select gave the label and the select the same id. Both fixed.
- The mock API returned records without IDs or merchant names, unlike the real API. Fixed in the mock rather than by weakening the parser.
- The bundle reached 1,140 kB because copied components pulled in unused file icons and illustrations. Trimmed to 719 kB.
- The independent review found the Retrieval Inspector could show one search's ranks under a later search. Fixed, along with five smaller findings.
- Docker builds in this sandbox failed TLS through the session proxy. Worked around with locally re-tagged base images and a scratch Compose override. No repository file changed for this.

**Decisions.** Indigo brand. Focused-conversation layout (DESIGN.md section 3). Native select for the demo scenario. Container queries for evidence cards. Dark mode and route splitting deferred.

**Next step.** Split operator routes into lazy chunks, then run the live eval when paid calls are approved.
