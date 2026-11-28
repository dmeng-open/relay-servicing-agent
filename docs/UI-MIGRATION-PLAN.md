# UI migration plan: Relay frontend to Untitled UI React

Design target: [DESIGN.md](DESIGN.md). Starting point: [UI-UX-AUDIT.md](UI-UX-AUDIT.md).

## 1. Strategy

Migrate in place, page by page, inside the existing Vite app. Keep the data layer (`src/api/*`, `AppContext`, `useConversation`, `runState`) as it is, because it already implements streaming, reconnect, cancel and approval correctly. Replace only presentation. Each task ends with typecheck, lint, build and the browser suite that covers the page.

Not done: a framework migration, a new state library, new API calls for features the backend does not have, or any change to the agent, retrieval, auth or approval code.

## 2. Dependencies

Installed with the official CLI (`npx untitledui@latest init . --vite -c indigo -y`, then `npx untitledui@latest add <components> -y`). Verified on a scratch copy first: init adds `src/styles/{globals,theme,typography}.css`, changes one import in `index.css`, and installs packages.

| Package | Why |
|---|---|
| `react-aria-components`, `react-aria`, `@react-stately/utils` | Behaviour and accessibility under every Untitled UI component |
| `@untitledui/icons` | The icon set |
| `tailwind-merge` | `cx()` class merging |
| `tailwindcss-react-aria-components`, `tailwindcss-animate`, `@tailwindcss/typography` | Tailwind plugins the Untitled UI CSS loads |
| `@fontsource-variable/inter` | Self-hosted Inter (the CSP blocks font CDNs) |

Packages the CLI adds only for components Relay doesn't use (`input-otp`, `@untitledui/file-icons`) are removed with those components. No chart library: meters use Untitled UI progress bars.

## 3. Compatibility

| Item | Finding | Handling |
|---|---|---|
| React 19.3, Tailwind 4.3, Vite 8 | Same versions Untitled UI targets | None |
| TypeScript 7 (repo) vs 6 (Untitled UI) | Possible stricter errors | Fix in copied files if needed |
| `@/` imports in components | Repo has no alias | Add `paths` in `tsconfig.app.json` and `resolve.alias` in `vite.config.ts` |
| Kebab-case file names in components | Repo features use PascalCase | Copied files keep upstream names. Relay files keep the repo convention. |
| oxlint `only-export-components` | Some Untitled UI files export constants | Warnings only |
| React Aria `onPress` | Different from `onClick` | Use `onClick` where Untitled UI forwards it, `onPress` otherwise |

## 4. Licensing

The components come from the open-source repository `github.com/untitleduico/react`, MIT licence, copied by the official CLI without a PRO key. PRO components and page examples are not used and no PRO source was copied. Untitled UI's licence covers only those files. The CLI copied an Affirm payment logo along with other payment icons. CLAUDE.md forbids Affirm branding, so every copied file Relay doesn't import is deleted.

## 5. Component mapping

| Existing | Becomes |
|---|---|
| `components/ui.tsx` `Button` | Untitled UI `Button` (`primary`, `secondary`, `tertiary`, `link-color`, `primary-destructive`) |
| `Badge`, `statusTone` | Untitled UI `Badge`/`BadgeWithDot` + `components/status.ts` (typed status table) |
| `ModeBadge` | `ModeBadge` built on `BadgeWithDot` in the page header toolbar |
| `Alert` | `components/alert.tsx` built from tokens and `FeaturedIcon` (Untitled UI's alert is PRO) |
| `EmptyState` | Untitled UI `EmptyState` |
| `Spinner` | Untitled UI `LoadingIndicator` |
| `JsonBlock` | `components/code-block.tsx` (operator only) |
| `Shell` | `app/Shell.tsx` on Untitled UI sidebar navigation and mobile header |
| `OperatorBanner` (in RunsPage) | `app/operator.ts` (constant) + page header subtitle |
| `TurnView` | `MessageRow` (customer) + `AgentReply` (agent) |
| `EvidenceCard` | `financial/*` registry and `KnowledgeCitation` |
| `ApprovalCard` | `ApprovalCard` + Untitled UI `Modal` + `SupportCaseConfirmation` |
| `TraceInspector` | `TraceTimeline` in a `SlideoutMenu`, plus `RetrievalInspector` |
| Runs table | Untitled UI `Table` + `Tabs` + `Input` + `SlideoutMenu` |
| Eval table | `MetricCard` grid + Untitled UI `Table` + `ProgressBar` meters |
| Personal agent boxes | Step cards + `DelegationFlow` diagram |

## 6. Frontend component architecture

```
src/
├── api/                    unchanged (client, http, mock, types, schema)
├── app/                    AppContext, context, Shell, nav config, operator constants
├── components/
│   ├── base/ application/ foundations/   Untitled UI (CLI copies)
│   ├── relay/              Relay-wide pieces: alert, mode-badge, page-header, wordmark, metric-card, code-block
│   ├── format.ts           money and dates (unchanged API)
│   └── status.ts           typed status → badge colour and label
├── features/
│   ├── workspace/          WorkspacePage, Welcome, Conversation, MessageRow, AgentReply, Composer,
│   │                       AccountPanel, useConversation (unchanged), runState (unchanged), useStickToBottom
│   ├── financial/          registry.ts (groupEvidence), RefundOverview, PaymentSchedule, LoanSummary,
│   │                       TransactionComparison, KnowledgeCitation, FallbackEvidence, InvestigationProgress,
│   │                       ApprovalCard, SupportCaseConfirmation, HandoffCard
│   ├── trace/              TraceTimeline, RetrievalInspector
│   ├── runs/ evals/ delegate/
├── styles/                 Untitled UI theme, globals, typography
└── utils/ hooks/           Untitled UI cx and hooks
```

## 7. Backend contracts used

All existing, unchanged: `/v1/meta`, `/v1/demo/scenarios`, `/v1/auth/demo-login`, `/v1/conversations`, `/v1/conversations/{id}/runs`, `/v1/runs/{id}`, `/v1/runs/{id}/events` (SSE), `/v1/runs/{id}/cancel`, `/v1/proposals/{id}/approve`, `/v1/runs`, `/v1/runs/{id}/trace`, `/v1/evaluations/latest`, `/v1/delegated/grants`, `/v1/delegated/investigations`.

**One addition:** `GET /v1/evaluations/retrieval`, operator only, returns the existing `backend/evals/reports/retrieval.json` validated by a Pydantic model, or `null` when the file is absent. It reads a file the retrieval eval already writes. `.dockerignore` stops excluding that one report so the image carries it. No retrieval code changes.

## 8. Hybrid search boundaries

The frontend reads retrieval data only from:
1. `tool.started` for `search_policy` (`input.query`),
2. `tool.finished` for `search_policy` (status, duration, source IDs),
3. `evidence.added` with `kind: policy` (title, trust, version, excerpt, lexical rank, semantic rank),
4. the retrieval eval report.

Fused scores, candidate counts and raw similarity scores are not recorded, so the Retrieval Inspector says "not recorded" for them rather than computing or inventing them. The pipeline diagram names the stages in `policy_search.py`: full-text search, embedding search, reciprocal rank fusion, trust tier, top 2.

Files that must not change: `backend/app/domain/policy_search.py`, `backend/app/agent/*`, `backend/app/db/seed.py`, `backend/app/domain/fixtures.py`, `backend/evals/retrieval.py`, `backend/evals/retrieval.jsonl`, all migrations. The final regression diff checks this.

## 9. Protected capabilities

Listed in [UI-UX-AUDIT.md section 11](UI-UX-AUDIT.md#11-protected-capabilities).

## 10. Implementation sequence

| # | Task | Depends on | Acceptance | Verify | Estimate |
|---|---|---|---|---|---|
| T1 | Foundation: CLI init (indigo), add components, `@/` alias, Inter, prune unused copies | none | App renders unchanged pages with Untitled UI CSS loaded; no Affirm files | typecheck, lint, build, mock e2e | 45 min |
| T2 | Relay primitives: status table, alert, mode badge, page header, wordmark | T1 | Old `ui.tsx` deleted, all imports moved | typecheck, mock e2e | 30 min |
| T3 | Shell: sidebar with groups, collapse, mobile header, account card, skip link | T2 | Nav works at 1440 and 390, keyboard reaches skip link then nav | mock e2e (updated selectors) | 45 min |
| T4 | Workspace frame: header with demo toolbar, welcome, composer, smart scroll | T3 | Suggestions send real questions; scrolling up stops auto-follow | mock + real e2e | 60 min |
| T5 | Agent reply: message rows, investigation progress, answer, citations, clarify, errors, hand-off | T4 | Every outcome renders; no tool names in customer copy | mock + real e2e | 60 min |
| T6 | Financial registry: refund, schedule, loan, transactions, knowledge, fallback | T5 | Values equal evidence facts; policy separate from account | real e2e asserts amounts | 60 min |
| T7 | Approval: card, modal, confirmation, replay | T6 | One case, replay shows same case | real e2e | 30 min |
| T8 | Account panel and trace slide-out | T6 | Panel shows verified records only; trace has every tool call | e2e | 30 min |
| T9 | Agent Runs: table, filters, run detail slide-out, timeline, retrieval inspector | T2 | Ranks shown equal evidence facts; missing telemetry labelled | real e2e | 75 min |
| T10 | Retrieval report route + Evaluations page | T2 | Route test, contract regenerated, page numbers equal JSON | pytest, real e2e | 60 min |
| T11 | Personal Agent: steps, flow diagram, refusal | T2 | 403 shown; flow reflects real states | e2e | 45 min |
| T12 | Visual review passes (3 on Workspace), responsive sweep at 5 widths | T4 to T11 | Issues found are fixed, screenshots saved | Playwright screenshots | 60 min |
| T13 | Regression: backend tests, lint, evals, retrieval eval diff, protected-file diff | all | Same results as the baseline | commands | 30 min |
| T14 | Compose deployment, smoke, real-stack e2e on :8080 | T13 | Fresh stack healthy, smoke passes | docker compose, smoke.py | 30 min |
| T15 | Docs: build log, status, transformation report, demo guide | all | Every claim backed by a run | review | 30 min |

Total about 12 hours of planned effort, compressed by working on shared pieces once.

## 11. Regression testing

- Keep both Playwright suites. Update selectors where accessible names change, and keep every behavioural assertion: refund amounts, five tool calls, approval and replay with the same case ID, clarify then follow-up, two timeouts then hand-off, cross-customer denied, delegated 403, mobile trace and menu, skip link and focus.
- Add assertions for the new behaviour: welcome suggestions, smart scroll, citation navigation, retrieval inspector ranks, retrieval eval numbers equal the JSON.
- Backend: full pytest (adds a test for the new route), ruff, mypy, contract test with regenerated OpenAPI types.
- Evals: fixture agent eval and retrieval eval must match the baseline counts exactly.
- `git diff --stat` on the protected backend files must be empty.
