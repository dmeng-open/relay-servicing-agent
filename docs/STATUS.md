# Status

**Where things stand.** Phases 0 to 8 built the product. Phase 9 aligned the docs. Phases 10 and 11 moved the frontend to Untitled UI React ([UI-TRANSFORMATION-REPORT.md](UI-TRANSFORMATION-REPORT.md)). Not built: MCP adapter, pgvector, hosted deployment, dark mode.

## UI transformation phases

| Phase | Work | Status |
|---|---|---|
| 0 | Audit, baseline, before screenshots | Done |
| 1 | Design and migration plan | Done |
| 2 to 3 | Untitled UI foundation, application shell | Done |
| 4 to 6 | Customer Workspace, generative financial UI, citations | Done |
| 7 to 9 | Agent Runs, Retrieval Inspector, Evaluations, Personal Agent | Done |
| 10 to 11 | Polish, three review passes, responsive matrix | Done |
| 12 | Regression | Done |
| 13 | Local deployment | Done |
| P2 | Dark mode, route code splitting | Deferred |

**Last verified (2026-11-28).**
- Fresh Compose project serves http://localhost:8080 at migration `af1c042720cf`. Smoke 13/13.
- Backend: 82 passed. ruff, format and mypy clean.
- Browser tests: 9 on the UI mock, 6 on the real stack (dev server and the deployed stack), 5-width screenshot matrix.
- Fixture eval: agent 28/30, baseline 0/30. Same counts and failed cases as before the redesign.
- Retrieval eval: identical to before the redesign. The right policy is in the top 2 for 12 of 14 held-out queries, and the planted FAQ for 0 of 30.
- No file in the agent, retrieval, auth, approval, database, eval or deployment paths changed.

**Risks and open items.**
- The JS bundle grew from 93 kB to 213 kB gzipped, mostly React Aria. Route splitting would reduce it.
- The 30-case live eval hasn't been run. It makes paid model calls and needs approval.
- Tool correctness is 29/31, below the 95% target.
- In this sandbox, Docker builds need a proxy CA workaround (see the transformation report). A normal machine doesn't.

**Blockers.** None.

**To pick up again.**
1. `docker compose up -d db`, or use any PostgreSQL on 127.0.0.1:5433 with the `relay` role.
2. Read the latest section of [BUILD-LOG.md](BUILD-LOG.md), then the limitations in [UI-TRANSFORMATION-REPORT.md](UI-TRANSFORMATION-REPORT.md).
3. Browser tests: `cd frontend && RELAY_ADAPTER=mock npx playwright test e2e/ui-mock.spec.ts`. On a machine with a preinstalled Chromium, set `PW_CHROMIUM` to its path.
