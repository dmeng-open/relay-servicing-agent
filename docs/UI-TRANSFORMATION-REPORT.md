# UI transformation report: Relay on Untitled UI React

Date: 2026-11-28. Baseline commit `1d3ad21`. Design: [DESIGN.md](DESIGN.md). Plan: [UI-MIGRATION-PLAN.md](UI-MIGRATION-PLAN.md). Audit: [UI-UX-AUDIT.md](UI-UX-AUDIT.md).

Relay's frontend now runs on the open-source Untitled UI React components, installed with the official CLI. The backend, agent loop, hybrid policy search, auth and approval code did not change. One read-only route was added so the Evaluations page can show the retrieval eval that already existed.

## Deliverables

| # | Deliverable | Status |
|---|---|---|
| 1 | Redesigned, working application | Done. Both browser suites pass on the deployed stack. |
| 2 | Official Untitled UI components | Done. 19 components, installed with `npx untitledui@latest`. |
| 3 | One visual language | Done. Untitled UI tokens only. Teal and the hand-made components were removed. |
| 4 | Customer Workspace | Done. Three review passes. |
| 5 | Generative financial UI | Done. Typed record parser plus a fixed set of components. |
| 6 | Customer-friendly financial evidence | Done |
| 7 | Customer-friendly knowledge citations | Done |
| 8 | Hybrid search preserved | Done. No retrieval file changed; the eval matches the baseline exactly. |
| 9 | Agent Runs redesign | Done |
| 10 | Retrieval Inspector | Done, limited to what the trace records |
| 11 | Evaluation Center | Done |
| 12 | Retrieval quality view | Done, from the existing report |
| 13 | Personal Agent redesign | Done |
| 14 | Responsive layouts | Done at 1920, 1440, 1280, 768 and 390 px |
| 15 to 16 | Design and migration docs | Done |
| 17 | Before and after screenshots | Done: `docs/screenshots/before/`, `docs/screenshots/after/` |
| 18 to 19 | Regression and hybrid search results | Done, below |
| 20 | Local deployment | Done. Fresh Compose project, smoke 13/13. |
| 21 to 23 | Limitations, decisions, demo guide | Below and in [DEMO.md](DEMO.md) |
| | Dark mode | Deferred (P2). See DESIGN.md section 15. |
| | Live-model browser check | Not run. It makes paid calls, and no approval was given for them. |

## Original problems and what changed

| Problem (audit section 5) | Change |
|---|---|
| Demo controls fill the customer screen | Scenario picker is a small select in the page header. Identity is in the sidebar account card. |
| Operator trace open by default | Trace moved to a slide-out, opened with "View trace" |
| Technical IDs shown to customers | Hidden. Source IDs and read times are under "Record details" in the account panel and in the trace. |
| Retrieval ranks shown to customers | Moved to the Retrieval Inspector on operator views |
| Account and policy evidence look alike | Account records are financial cards. Policies are quoted passages with a left rule and a "Relay policy" or "Third-party source, not Relay policy" badge. |
| Generic key/value cards | Refund overview with its two-step lifecycle, next payment, loan summary, side-by-side charge comparison |
| No welcome state | Greeting, one line on what Relay does, five suggested questions mapped to supported intents |
| Progress shows tool names | Plain steps: "Checking your refund", "Checking relevant policies" |
| Auto-scroll interrupts reading | Follows only near the bottom, with "Jump to latest" |
| Tiny `[1]` links | Numbered chips with a tooltip. Clicking moves focus to the source and outlines it. |
| "Approve again (replay test)" in the card | Approval goes through a confirmation dialog. The replay button is labelled as a demo. |
| Mode badge takes a row | Small badge in every page header, with a tooltip |
| Runs table clipped, no filters | Untitled UI table, outcome filter, search, summary counts, columns that hide by width |
| Retrieval eval missing from Evaluations | Retrieval method comparison from the existing report |
| Personal Agent unclear | Three steps beside a live flow diagram |
| Flat navigation | Grouped into Customer and Operations, collapsible to an icon rail |

## Untitled UI components adopted

Installed with `npx untitledui@latest init . --vite -c indigo -y` and `npx untitledui@latest add … -y`. MIT licence, no PRO key.

Button, ButtonUtility, CloseButton, Badge, BadgeWithDot, BadgeWithIcon, Avatar, Input, TextArea, NativeSelect, Tooltip, Table and TableCard, ButtonGroup, Modal, SlideoutMenu, EmptyState, LoadingIndicator, ProgressBar, FeaturedIcon, NavItemBase, MobileNavigationHeader. Checkbox and Dropdown come in through Table. Icons come from `@untitledui/icons`. Theme, typography and globals CSS come from the CLI.

**Relay-built, from Untitled UI primitives and tokens** (the matching Untitled UI pieces are PRO or absent): Alert, ModeBadge, PageHeader, MetricCard, StatusBadge, Wordmark, CodeBlock, the financial components, InvestigationProgress, TraceTimeline, RetrievalInspector, DelegationFlow. No PRO source was copied.

**Upstream components changed in Relay's copy.** Each change is marked with a `Relay:` comment.

| File | Change | Why |
|---|---|---|
| `select-native.tsx` | Label gets its own id | Upstream gave the label and the select the same id |
| `slideout-menu.tsx` | `className` sizes only the panel; adds `dialogLabel` | Upstream also put `className` on the full-screen overlay, which pinned the panel left. Every dialog was named "Slideout menu". |
| `table.tsx` | An explicit `size` prop wins | Upstream always took the context default (`md`), so `size="sm"` did nothing |
| `empty-state.tsx` | Trimmed to the slots used; title is an `h2` | The unused slots pulled about 300 kB of source; pages already have an `h1` |
| `mobile-header.tsx` | Relay wordmark | Upstream showed the Untitled UI logo |

The CLI also copied real companies' payment logos. CLAUDE.md forbids real company branding, so they were deleted. `scripts/unreachable.mjs` lists every copied file the app never imports. Run it after any `untitledui add`.

## Frontend architecture

```
src/api/          unchanged contract layer (+ retrievalEvaluation)
src/app/          Shell (Untitled UI sidebar, React Aria RouterProvider), context, operator id
src/components/   Untitled UI copies (base, application, foundations) + relay/ primitives + format
src/features/
  financial/      records.ts parses Evidence into typed records; components render only those
  workspace/      WorkspacePage, Turn, Welcome, Composer, AccountPanel, useStickToBottom
                  useConversation.ts and runState.ts unchanged
  trace/          TraceTimeline, RetrievalInspector
  runs/ evals/ delegate/
```

**How the generative UI stays honest.** `parseRecord` turns each `Evidence` into a typed record (loan, payment, refund, schedule, policy). It checks each fact's type at that one boundary. A record that doesn't parse becomes `unknown` and is shown as labelled facts. Components never read raw facts, so every number on screen is a field a tool returned. The one derived figure is "balance remaining", a ratio of two fields of the same loan record. The UI never calls a charge a duplicate; the validated answer text does. The model has no way to pick components or send markup.

## Protected backend capabilities

`git diff 1d3ad21 -- backend/app/domain backend/app/agent backend/app/db backend/app/security backend/app/config.py backend/evals/retrieval.py backend/evals/retrieval.jsonl backend/evals/run.py backend/evals/baseline.py backend/evals/dataset.jsonl backend/alembic backend/pyproject.toml backend/uv.lock docker-compose.yml frontend/nginx.conf frontend/security-headers.conf frontend/Dockerfile` is empty.

All backend changes:

| File | Change |
|---|---|
| `app/api/routes_operator.py`, `app/api/schemas.py` | `GET /v1/evaluations/retrieval`: operator only, reads `evals/reports/retrieval.json`, returns `null` if it is missing |
| `tests/test_retrieval_report.py` | 3 tests: operator gets the file's numbers, customer 403, anonymous 401, missing file returns null |
| `.dockerignore` | Ships `evals/reports/retrieval.json` in the image (still excludes `latest-*.json`) |
| `evals/reports/latest-fixture.json` | Regenerated by a real fixture eval run |

## Hybrid search preservation

| Check | Result |
|---|---|
| Retrieval code, embedding model, chunking, index, fusion, trust tier, top-k | Unchanged (empty diff above) |
| `uv run python -m evals.retrieval` after the change | Every hit@1, hit@2, MRR, third-party count and miss list equals the baseline for all 5 methods. Shipped method: held-out 12/14, MRR 0.893, third-party FAQ in top 2 for 0 of 30. |
| `tests/test_retrieval.py` | Passes (in the 82) |
| Agent still grounds on policy | Every refund answer in the browser suite cites a policy. The trace shows `search_policy` before planning. |
| Retrieval Inspector ranks | The real-stack test reads `/v1/runs/{id}/trace` and checks that each rank shown equals the recorded `lexical_rank` and `semantic_rank` |

## Test results (run 2026-11-28, this container)

| Check | Before | After |
|---|---|---|
| Backend pytest | 79 passed | 82 passed |
| ruff, ruff format, mypy | clean | clean |
| Frontend typecheck, build | clean | clean |
| Frontend lint | clean | 0 errors. 16 fast-refresh warnings, all in copied Untitled UI files. |
| UI mock Playwright | 6 passed | 9 passed. Adds welcome, citations and account panel, smart scroll, cancel approval. |
| Real-stack Playwright, dev server | 6 passed | 6 passed |
| Real-stack Playwright, deployed stack (:8080) | n/a | 6 passed |
| Viewport matrix (5 widths × 5 pages) | n/a | 5 passed, 25 screenshots |
| Fixture agent eval | 28/30, held out 8/10, tools 29/31, grounded 92/92 | Same counts and same failed cases. p50/p95 92/4102 ms on the Compose database. |
| Retrieval eval | see above | identical |
| Smoke, fresh Compose | n/a | 13/13 |

Bundle size: JS 298.9 kB (93.1 kB gzip) before, 719.5 kB (213.2 kB gzip) after. CSS 20.2 kB (5.2 kB) before, 149.9 kB (22.1 kB) after. Most of the JS increase is React Aria, which supplies the dialogs, focus management, tables and tooltips. Pruning unused copies brought the bundle down from 1,140 kB, and route-level code splitting would cut it further.

## Deployment

A fresh Compose project (`docker compose -p relay-verify up --build -d`, database on 5434, web on 8080) started, migrated, seeded and passed its health checks. `/readyz` reports migration `af1c042720cf`. The CSP and frame headers are served unchanged.

This sandbox re-signs TLS through a proxy, so Docker builds can't fetch packages with stock base images. For this run only, local copies of `python:3.12-slim` and `node:24-alpine` that trust the proxy CA were built under the same tags, and Compose ran with a scratch override (`network: host` plus `HTTPS_PROXY`). No repository file was changed for this. On a normal machine, `docker compose up --build` needs nothing extra.

## Independent review

A separate reviewer audited the diff. It found no XSS, no double-submit and no backend behaviour change. All of its findings except one were fixed:
- **Important.** When the model searched policy twice, the Retrieval Inspector could show the first search's ranks for the second. The backend records ranks only for the first search that returns a policy. Later searches now say "Not recorded for this search".
- **Nits fixed.** Citation numbers now follow the rendered order (charges first). The confirm button disables if the offer expires while the dialog is open. A superseded Personal Agent run is dropped. Duplicate citation IDs are merged. An empty eval split no longer divides by zero.
- **Not fixed.** A malformed `retrieval.json` returns 500 on an operator-only route. The file is written by Relay's own eval.

## Remaining limitations

- Dark mode is not built.
- Run history shows the newest 100 runs with client-side filtering and no pagination. The backend caps the list at 200.
- The Retrieval Inspector can't show fused scores, candidate counts or documents below the top 2, because the trace doesn't record them. Showing them would need a backend trace change, which was out of scope.
- The bundle grew. See above.
- Accessibility follows React Aria and was checked by keyboard tests (skip link, focus ring, dialogs, Escape, Enter to send). No full WCAG 2.2 AA audit was run, and none is claimed.
- Pre-existing, unchanged: `/v1/meta` reports `live_available: true` when `OPENAI_API_KEY` is set but empty, as Compose does by default. The UI doesn't use this field.
- The live model wasn't exercised in the browser. All results here are fixture mode.

## Recommended next steps

1. Split the operator pages into lazy-loaded routes to shrink the customer bundle.
2. Record the fused score and candidate count in the `search_policy` tool output, so the inspector can show them. This is a backend trace change and needs its own review.
3. Add dark mode with a full review pass on every financial component.
4. Run the live eval and a live browser pass once paid calls are approved.
