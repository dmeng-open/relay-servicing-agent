# Relay execution plan

This is the plan as written in Phase 0. It is kept as a record and not updated. Every phase in it is done. Phase 8 (hybrid policy search) was added later. docs/13, an interview brief, was removed before publishing. For progress, read [10-IMPLEMENTATION-PLAN.md](10-IMPLEMENTATION-PLAN.md) and [STATUS.md](STATUS.md).

This plan turns docs/00 to docs/13 into small tasks. Each task has an ID, a priority, a timebox, its dependencies, and the acceptance test that closes it. A task is done only when its acceptance test ran and passed. Results go into docs/BUILD-LOG.md. Session state goes into docs/STATUS.md.

The done condition for the whole program is docs/12-ACCEPTANCE-CRITERIA.md with every box checked against real evidence, or a box explicitly reported as cut.

Priority key. P0 is required for the demo. P1 is valuable and cut only if time runs out. P2 is optional and cut first.

Cut order if behind schedule: MCP adapter, pgvector, hosted deployment, extra dashboards, then the Personal Agent page polish. Auth, approval correctness, and the end-to-end refund flow are never cut.

## Environment found in Phase 0

| Tool | Version | Use |
|---|---|---|
| Docker / Compose | 29.6.1 / v5.3.0 | PostgreSQL for dev and tests, full stack deploy |
| Node / npm | 24.22.0 / 11.17.0 | Frontend build, Playwright |
| uv | 0.12.23 | Backend env, lockfile |
| Python | 3.12.15 (via uv) | Backend runtime, chosen over 3.14 for wheel coverage |
| git | 2.49.0 | Local commits only |
| Model credentials | None set | Fixture mode only; live mode blocked until `OPENAI_API_KEY` is supplied |

## Phase 0. Plan and architecture (1h)

| ID | Task | Pri | Box | Depends | Acceptance test |
|---|---|---|---|---|---|
| 0.1 | Inspect repo, toolchain, skills, credential presence | P0 | 20m | none | Versions table above; no secret printed |
| 0.2 | Write EXECUTION-PLAN.md and ADR.md | P0 | 40m | 0.1 | Files exist; each ADR lists alternatives and rationale |
| 0.3 | git init, .gitignore, BUILD-LOG, STATUS | P0 | 10m | 0.2 | `git status` clean after first commit |

## Phase 1. UI with typed mock adapter (3h)

| ID | Task | Pri | Box | Depends | Acceptance test |
|---|---|---|---|---|---|
| 1.1 | Scaffold Vite + React + TS + Tailwind, ESLint, strict tsconfig | P0 | 30m | 0.3 | `npm run build`, `npm run lint`, `npm run typecheck` exit 0 |
| 1.2 | `src/api/types.ts` mirroring docs/07 and `RelayApi` interface | P0 | 30m | 1.1 | Typecheck passes; every docs/07 route has a method |
| 1.3 | Mock adapter with scripted runs per scenario, labeled `UI MOCK` | P0 | 40m | 1.2 | Mock emits the docs/07 event types in seq order |
| 1.4 | App shell. 220px sidebar, chat, 360px collapsible inspector, mobile drawer | P0 | 40m | 1.1 | Layout visible at 1440 and 390 |
| 1.5 | Workspace. Scenario selector, identity banner, messages, loan and refund cards, citations, approval card, composer, streaming indicator, cancel and retry, error and empty states | P0 | 60m | 1.3, 1.4 | Click-through of refund scenario reaches approval card |
| 1.6 | Trace inspector with tool name, status, duration, sanitized I/O | P0 | 30m | 1.5 | Inspector lists each tool event of a run |
| 1.7 | Agent Runs and Evaluations pages (operator view) | P0 | 40m | 1.4 | Pages render mock rows; customer principal sees "operator only" |
| 1.8 | Personal Agent page (delegated, read-only) | P1 | 30m | 1.4 | Page shows scope, expiry, read-only label |
| 1.9 | Playwright screenshot gate at 1440 and 390 plus keyboard focus check | P0 | 40m | 1.5 to 1.8 | Screenshots saved under `docs/screenshots/phase1/`; test exits 0; I review the images |

## Phase 2. Backend foundation (3h)

| ID | Task | Pri | Box | Depends | Acceptance test |
|---|---|---|---|---|---|
| 2.1 | uv project, FastAPI app, settings, `/healthz`, `/readyz`, structured errors | P0 | 30m | 0.3 | `pytest` health tests pass; readyz checks DB |
| 2.2 | SQLAlchemy models for every docs/06 table, Alembic initial migration | P0 | 50m | 2.1 | `alembic upgrade head` on empty DB; `alembic downgrade base` clean |
| 2.3 | Idempotent seed (C1 to C7, policies, demo principals) | P0 | 30m | 2.2 | Seed twice; row counts unchanged |
| 2.4 | Auth. Demo login, HS256 tokens with role, scope, audience, expiry | P0 | 40m | 2.1 | Tests for expired, wrong audience, tampered token, wrong role |
| 2.5 | Domain services and typed read tools with ownership checks | P0 | 50m | 2.2, 2.4 | Cross-customer tool call returns not-found; outputs carry source_id and observed_at |

## Phase 3. Agent vertical slice (4h)

| ID | Task | Pri | Box | Depends | Acceptance test |
|---|---|---|---|---|---|
| 3.1 | Agent state, budget, tool registry and allowlist | P0 | 30m | 2.5 | Unit test rejects a tool not in the allowlist |
| 3.2 | Provider adapter. Deterministic fixture provider and OpenAI provider | P0 | 50m | 3.1 | Fixture tests pass; OpenAI path marked BLOCKED without key |
| 3.3 | LangGraph graph. classify, clarify, plan, tools, compose, validate, finish or handoff | P0 | 60m | 3.2 | Refund question on C1 completes with evidence refs R1, L1, schedule |
| 3.4 | Claim validator. Unknown evidence IDs and unsupported money or status claims trigger handoff | P0 | 30m | 3.3 | Test injects a bad draft and gets handoff |
| 3.5 | Run service, events persisted before emit, SSE with Last-Event-ID, run GET, startup reconciliation | P0 | 50m | 3.3 | SSE test reads ordered seq; reconnect resumes after given seq |
| 3.6 | OpenAPI export, generated TS schema, contract check in typecheck | P0 | 30m | 3.5 | `npm run typecheck` fails when a field is renamed in the backend |
| 3.7 | Real HTTP adapter in UI, mode label from backend, browser check | P0 | 40m | 3.6 | Browser run of refund scenario shows real trace from backend |

## Phase 4. Duplicate payment and approval (2h)

| ID | Task | Pri | Box | Depends | Acceptance test |
|---|---|---|---|---|---|
| 4.1 | Duplicate payment logic. Pending vs settled, two settled escalates | P0 | 40m | 3.3 | C2 answer says pending authorization; C4 escalates |
| 4.2 | Proposal persistence with payload hash, actor, expiry | P0 | 30m | 3.3 | proposal.created event carries hash and expiry |
| 4.3 | Approval endpoint. Row lock, actor check, hash check, expiry, unique case | P0 | 40m | 4.2 | Tests for wrong actor 404, expired 409, hash mismatch 409, replay same case, 10 concurrent approvals give 1 case |
| 4.4 | UI approval flow, repeated approval shows same case ID | P0 | 20m | 4.3, 3.7 | Browser click twice shows one case ID |

## Phase 5. Delegated read-only agent (2h)

| ID | Task | Pri | Box | Depends | Acceptance test |
|---|---|---|---|---|---|
| 5.1 | Delegated token mint, `POST /v1/delegated/investigations` | P1 | 40m | 3.5 | Delegated run completes; proposal is not approvable by delegated token (403) |
| 5.2 | Personal Agent page on real API | P1 | 30m | 5.1 | Browser shows delegated run result and read-only label |

## Phase 6. Evaluation and hardening (4h)

| ID | Task | Pri | Box | Depends | Acceptance test |
|---|---|---|---|---|---|
| 6.1 | 30-case JSONL dataset in the docs/09 category mix, held-out split | P0 | 50m | 4.3 | Loader validates schema and category counts |
| 6.2 | Eval runner `python -m evals.run --mode fixture|live`, baseline, metrics with numerator and denominator | P0 | 60m | 6.1 | JSON report written and stored in eval_runs |
| 6.3 | Evaluations page on real report | P0 | 20m | 6.2 | Browser shows the same numbers as the JSON file |
| 6.4 | Security tests. Cross-customer, scope, token tampering, injection, input cap, rate limit | P0 | 40m | 4.3 | pytest security module passes |
| 6.5 | Failure injection. Tool timeout, malformed model output, disconnect | P0 | 30m | 3.5 | Each yields handoff or partial answer, never a fabricated claim |
| 6.6 | Playwright e2e against the real stack | P0 | 40m | 4.4 | e2e suite exits 0 |

## Phase 7. Local deployment and handoff (3h)

| ID | Task | Pri | Box | Depends | Acceptance test |
|---|---|---|---|---|---|
| 7.1 | Dockerfiles (non-root), Compose with DB healthcheck, migrate and seed step, volume, `.env.example` | P0 | 50m | 6.6 | `docker compose up --build` from clean state serves UI on one origin |
| 7.2 | Fresh-start, restart-persistence and health smoke script | P0 | 30m | 7.1 | Script exits 0; a case survives restart |
| 7.3 | Secrets scan and release checklist pass | P0 | 20m | 7.2 | Scan finds no secrets; docs/12 boxes checked with evidence |
| 7.4 | README commands, demo script, talking points, known limitations | P0 | 40m | 7.3 | README steps reproduce the demo from scratch |
| 7.5 | Optional MCP read-only adapter, pgvector, hosted deploy | P2 | n/a | 7.4 | Cut unless time remains; hosted needs user approval |

Bug reserve. 2h across phases.

## Verification gates

- Every phase ends with lint, typecheck, and tests for what exists, run for real, with output recorded in the build log.
- Phase 1 and Phase 3 end with a browser check and screenshots I open and inspect.
- Phase 4 and Phase 6 end with one independent review subagent on the auth and approval code. The user asked for few subagents, so pstack's multi-model panels and ten-lane swarms are replaced by one reviewer per gate. This substitution is reported.
