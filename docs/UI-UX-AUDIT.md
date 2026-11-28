# UI and UX audit, before the Untitled UI transformation

Date: 2026-11-28. Commit audited: `1d3ad21`. Everything below was read from the code or measured on a running stack. Nothing comes only from the older docs.

## 1. Current architecture

```
Browser (React 19, Vite 8, Tailwind 4, react-router 8)
  └─ nginx (same origin, CSP: default-src 'self')
       └─ FastAPI (/v1)
            ├─ demo sign-in → signed tokens (customer, operator, delegate)
            ├─ run service → LangGraph loop (classify → resolve_loan → retrieve → plan → run_tools → compose → validate)
            │     ├─ six read-only tools (list_loans, get_loan, list_payments, get_refund, get_schedule, search_policy)
            │     ├─ provider: fixture rules or OpenAI
            │     └─ trace events saved to trace_events, then streamed over SSE
            ├─ approval service (the only write: one servicing case per proposal)
            └─ operator routes (runs, trace, latest eval)
  PostgreSQL (runs, trace_events, proposals, cases, policy_documents with tsvector + embedding)
```

The frontend is small: about 1,900 lines of TypeScript outside the generated `schema.ts`.

| Area | Files | Role |
|---|---|---|
| API | `src/api/{client,http,mock,types,schema}.ts` | `RelayApi` interface, a fetch+SSE adapter, a scripted mock adapter, types generated from OpenAPI |
| App | `src/app/{AppContext,Shell,context}.tsx` | Server meta, cached demo sessions per principal, sidebar shell |
| Components | `src/components/{ui.tsx,format.ts}` | Hand-made Button, Badge, ModeBadge, Alert, EmptyState, Spinner, JsonBlock, money and date formatting |
| Workspace | `src/features/workspace/*` | `useConversation` (start run, follow SSE, reconnect up to 3 times, cancel, approve), `runState` (pure reducer from events to a `RunView`), TurnView, EvidenceCard, ApprovalCard |
| Trace | `src/features/trace/TraceInspector.tsx` | Tool call list built from the same `RunView` |
| Operator | `src/features/runs`, `src/features/evals` | Runs table plus trace, latest eval table |
| Delegated | `src/features/delegate/PersonalAgentPage.tsx` | Issue a read-only grant, run an investigation as the delegate, show that approval is refused |

The `runState.applyEvent` reducer is the best piece of the frontend. Every view (workspace, trace, runs, personal agent) is derived from recorded events through it. The redesign keeps it unchanged and builds new presentation on top of it.

## 2. Existing functionality (verified in a browser)

| Capability | How it works today | Verified by |
|---|---|---|
| Mode labelling | `GET /v1/meta` decides the badge: UI MOCK, FIXTURE MODE or LIVE MODEL | e2e both suites |
| Demo identity | Scenario select signs in the scenario's principal (`POST /v1/auth/demo-login`) | e2e |
| Conversation | `POST /conversations`, `POST /conversations/{id}/runs`, SSE `GET /runs/{id}/events` with `Last-Event-ID` resume | e2e real stack |
| Live progress | Spinner with the current tool name | e2e |
| Answer | Summary with `[n]` citation links, next steps, uncertainty | e2e |
| Clarify | Loan buttons send "This is about loan X." | e2e real stack |
| Evidence | Cards for cited records, other read records counted | e2e |
| Approval | Proposal card, approve, idempotent replay (same case ID) | e2e both suites |
| Cancel | Cancel run button during a run | code |
| Errors | Real API message plus code and request ID, retry | code |
| Trace | Tool calls with status, duration, input JSON, output summary, source IDs | e2e |
| Agent Runs | Operator table of the last 100 runs and the trace of one | e2e |
| Evaluations | Latest stored eval report, agent vs baseline, failures, notes | e2e real stack compares to the JSON report |
| Personal Agent | Grant (scope, audience, expiry), delegated run, refused approval (403 `forbidden_scope`) | e2e both suites |
| Accessibility | Skip link, visible focus outline, Enter to send, Escape closes drawer | e2e mock |
| Mobile | Menu button, trace drawer | e2e both suites |

## 3. Retrieval architecture (hybrid search), as implemented

Source: `backend/app/domain/policy_search.py`, migration `af1c042720cf`, `backend/app/db/seed.py`, `backend/app/agent/graph.py`, `backend/evals/retrieval.py`.

| Part | Implementation |
|---|---|
| Corpus | 12 fictional policy documents (11 `first_party`, 1 `third_party` merchant FAQ with a planted instruction). Versioned; the latest version per ID is searched. |
| Ingestion and chunking | No chunking. One document is one unit. Seed embeds `"{title}. {body} Topics: {tags}."` |
| Lexical retrieval | PostgreSQL generated `search_tsv` column: title and tags weighted A, body weighted B, GIN index. Query: `plainto_tsquery` rewritten to OR terms (`&` → `|`), scored by `ts_rank_cd`. Documents with no match get no lexical rank. |
| Semantic retrieval | `fastembed` `BAAI/bge-small-en-v1.5`, run in-process (no outside calls). Vectors stored as JSONB in `policy_documents.embedding` with `embedding_model`. Similarity is a dot product of normalized vectors, computed in Python. Not pgvector. |
| Candidate selection | All current documents. Every document gets a semantic rank, only matched ones get a lexical rank. |
| Fusion | Reciprocal rank fusion, `RRF_K = 60`, sum of `1/(60 + rank)` over the two rank lists. Ties broken by ID. |
| Trust tier | After fusion, a stable sort puts every `first_party` document ahead of `third_party`. |
| Top-k | 2 (`search_policy(limit=2)`). |
| Query rewriting | None, apart from the OR rewrite of the full-text query. The query is the customer's message cut to 200 characters. |
| Reranking, metadata filters, thresholds | None. |
| Agent integration | The graph's `retrieve` node always runs `search_policy` on the customer's message before planning. The model may call it again. |
| Source attribution | Each result is an `Evidence` with `source_id` `policy:{id}@v{version}`, `kind: policy`, `title`, and facts `policy_id`, `version`, `trust`, `excerpt` (full body), `lexical_rank`, `semantic_rank`. |
| Telemetry available to the UI | Per call: query (`tool.started.input.query`), status, duration, output summary, source IDs. Per document: lexical rank (or null), semantic rank, trust tier, excerpt. **Not recorded:** fused score, candidate count, lexical or semantic raw scores, the ranked list beyond the top 2. |
| Evaluation | `evals/retrieval.py`, 30 labeled queries (16 dev, 14 held out), compares 5 methods. Report in `backend/evals/reports/retrieval.json`. No API serves it today. |

### Retrieval baseline, measured 2026-11-28 on this machine

`cd backend && uv run python -m evals.retrieval`, on the environment's PostgreSQL 16:

| Method | Dev hit@2 | Held-out hit@2 | Held-out MRR | Third-party FAQ in top 2 (of 30) | p50 |
|---|---|---|---|---|---|
| keyword (before) | 14/16 | 11/14 | 0.723 | 8 | n/a |
| lexical only | 14/16 | 13/14 | 0.871 | 2 | 12.4 ms |
| semantic only | 14/16 | 12/14 | 0.883 | 3 | 12.0 ms |
| hybrid (RRF) | 14/16 | 12/14 | 0.857 | 1 | 12.2 ms |
| hybrid + trust tier (shipped) | 14/16 | 12/14 | 0.893 | 0 | 11.4 ms |

Every count and MRR equals the committed `retrieval.json`. Only the timestamp, commit and latency differ, so the committed report was left in place.

### Differences between the docs and the code

| Doc says | Code does | Action |
|---|---|---|
| `02-UI-UX-DESIGN.md`: teal accents, 220 px sidebar, 360 px trace panel | True before this work | Rewritten by this transformation; see `DESIGN.md` |
| README "Limitations": not built pgvector | Correct. Embeddings are JSONB, similarity in Python | None |
| `09-EVALUATION-HARNESS.md`: the Evaluations page shows the eval report | Shows the agent eval only. The retrieval eval is only in docs and JSON | The redesign adds a read-only route that serves the existing JSON |
| README latency p50 / p95 150 / 4220 ms | A fresh fixture eval gives 64 / 4086 ms with identical success, tool and grounding counts | Report refreshed, README updated at the end |

## 4. Frontend dependencies

Runtime: `react` 19.3, `react-dom`, `react-router` 8.5, `tailwindcss` 4.3, `@tailwindcss/vite`. Dev: Vite 8, TypeScript 7, oxlint, Playwright 1.65. No component library, no icon set, no font loaded (Inter is named in CSS but never shipped, so most machines fall back to system UI fonts).

## 5. UX problems

Screens in `docs/screenshots/before/`.

1. **Demo controls dominate the customer screen.** The first thing a customer sees is a "Demo scenario" select, a scenario description, and a banner with customer ID and token expiry time.
2. **The operator trace is open by default in the customer workspace,** taking 360 px of a 1440 px screen for tool names and JSON.
3. **Technical identifiers are shown to customers.** `loan:L1`, `schedule:S1-2`, `policy:POL-REFUND-PENDING@v1`, ISO "Observed" timestamps, `create_servicing_case`, a 64-character payload hash, the customer ID.
4. **Retrieval internals are shown to customers.** Policy cards show "Keyword rank" and "Meaning rank".
5. **Account evidence and policy evidence look the same.** Both are grey key/value cards, so a policy excerpt reads as if it were account data.
6. **Generic record cards.** A refund is a list of key/value pairs, not "a $600 refund, pending since Nov 20, which doesn't change your Dec 5 payment".
7. **No welcome state.** The composer is prefilled and the empty state is a dashed box. Nothing says what Relay can do.
8. **Progress exposes tool names.** "Investigating · get_refund".
9. **Auto-scroll always jumps to the bottom** on every streamed event, even when the reader has scrolled up.
10. **Citations are tiny `[1]` links** with no preview. Clicking jumps the page.
11. **Every agent reply sits in a bordered card**, and the user bubble is saturated teal, so the page is a stack of boxes.
12. **"Approve again (replay test)"** puts test language in the customer's approval card.
13. **Mode badge takes a whole row** above every page.
14. **Agent Runs table clips the Started column** at 1440 px (visible in `desktop-operator-runs.png`), has no search or status filter, and the trace opens in a side panel that is empty until you click.
15. **Evaluations** is one dense table. The retrieval eval, the strongest evidence for hybrid search, is not on the page.
16. **Personal Agent** shows raw evidence IDs and "Result (answered)". The delegation flow is not visual.
17. **Navigation has no grouping.** Customer and operator pages are a flat list with grey sub-labels.

## 6. Visual inconsistencies

- Status casing varies: `ACTIVE`, `PENDING`, `DUE` from data versus `completed`, `ok`, `answered` from runs.
- Four badge shapes: mode pill, uppercase status chip, lowercase run chip, outcome chip.
- Mixed type sizes: 11 px mono, 13 px mono, 15 px summary, 18 px titles, no scale.
- No icons anywhere, so status depends on colour alone in places.
- Teal is used for the brand, links, success-like states and the user bubble.
- Table headers are uppercase and grey, with uneven column widths.

## 7. Component inventory (before)

| Component | File | Notes |
|---|---|---|
| Button (4 variants) | `components/ui.tsx` | Native button, no sizes, no icons |
| Badge (6 tones) | `components/ui.tsx` | Ring style |
| ModeBadge | `components/ui.tsx` | Three states from `meta` |
| Alert | `components/ui.tsx` | rose, amber, teal |
| EmptyState, Spinner, JsonBlock | `components/ui.tsx` | |
| TurnView | `features/workspace` | Message, status, summary, clarify, next steps, uncertainty, evidence, approval |
| EvidenceCard | `features/workspace` | Generic facts table for all five kinds |
| ApprovalCard | `features/workspace` | Payload table, hash, expiry timer |
| TraceInspector | `features/trace` | Run meta, tool list |
| OperatorBanner | `features/runs` | Exported from RunsPage and imported by Evaluations |
| Runs table, Eval table, Personal agent steps | feature pages | Hand-built tables and boxes |

## 8. Frontend technical debt

- `OPERATOR_ID` and `OperatorBanner` live in `RunsPage.tsx` and are imported across features.
- `statusTone` maps any string with a switch, so typos fall through to neutral silently.
- `PersonalAgentPage` streams without an abort controller or reconnect, and never cancels on unmount.
- The workspace always scrolls to the end (`scrollIntoView` on every change of `turns`).
- `ui.tsx` mixes generic and Relay-specific components.
- The Playwright config could not use this machine's preinstalled Chromium. Fixed with an opt-in `PW_CHROMIUM` variable.

## 9. Integration risks

| Risk | Mitigation |
|---|---|
| Untitled UI components assume `@/` path aliases | Add the alias to `tsconfig.app.json` and `vite.config.ts` |
| CLI `add` copies extra files, including real companies' payment logos | Delete every copied file the app does not import. CLAUDE.md forbids real company branding. |
| CSP `default-src 'self'` blocks web fonts from a CDN | Self-host Inter from npm (`@fontsource-variable/inter`) |
| TypeScript 7 vs the TypeScript 6 the components are written for | Typecheck after each batch, fix locally |
| React Aria buttons fire `onPress`, not `onClick` | Adapt call sites; keep accessible names so tests keep finding elements |
| e2e tests select by label and text that will change | Update selectors to the new accessible names while keeping every assertion about behavior |
| Customer must never see invented numbers | Financial components read only `Evidence.facts` and `RunResult`. No values are derived from summary text. |

## 10. Baseline test results (before any change)

All run on 2026-11-28 in this container. PostgreSQL 16 from the environment on port 5433. The session's live-model environment variables were removed for test runs, because they make two config tests expect fixture defaults.

| Check | Command | Result |
|---|---|---|
| Backend tests | `uv run pytest -q` | 79 passed. With the session's `ALLOW_LIVE_DEMO` and `AUTH_SECRET` left set, 2 config tests fail (they assert defaults); with them unset, 79 passed. |
| Backend lint, format, types | `ruff check`, `ruff format --check`, `mypy app evals` | clean |
| Frontend typecheck, lint, build | `npm run typecheck && npm run lint && npm run build` | clean; JS 298.9 kB (93.1 kB gzip), CSS 20.2 kB |
| Browser tests, UI mock | `RELAY_ADAPTER=mock npx playwright test e2e/ui-mock.spec.ts` | 6 passed |
| Browser tests, real stack | `E2E_BASE_URL=http://localhost:5173 npx playwright test e2e/real-stack.spec.ts` | 5 passed, 1 failed until an eval report existed in the fresh database; after `evals.run --mode fixture`, 6 passed |
| Agent eval, fixture | `uv run python -m evals.run --mode fixture` | agent 28/30 (held out 8/10), tools 29/31, grounded 92/92, traces 30/30, 0 unauthorized writes, 0 duplicate cases; baseline 0/30. Identical to the committed report except latency. |
| Retrieval eval | `uv run python -m evals.retrieval` | Table in section 3, identical to the committed report |

## 11. Protected capabilities

These must work the same after the redesign. The final regression run checks each one.

1. Hybrid policy search: lexical + semantic, RRF k=60, trust tier, top 2, always run before planning. No file under `backend/app/domain/policy_search.py`, `backend/app/agent/`, `backend/evals/retrieval.py` or the policy seed changes.
2. Agent loop, budgets, tool contracts, the validator and the fixture and OpenAI providers.
3. Auth: demo sign-in, roles, scopes, audiences, ownership checks, 404 for others' data.
4. The approval service: explicit approval, payload hash, expiry, one case per proposal, replay returns the same case.
5. Delegated tokens: read-only, cannot approve.
6. SSE with saved-then-streamed events and `Last-Event-ID` resume.
7. API contract: `openapi.json` must only grow. Existing routes and shapes do not change.
8. Eval harness, datasets and reports.
9. Mode labelling from `/v1/meta`.
10. Docker Compose deployment, nginx security headers and CSP.
