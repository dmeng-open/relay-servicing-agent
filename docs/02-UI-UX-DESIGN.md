# UI and UX

The UI uses React, Vite, TypeScript, Tailwind and the open-source [Untitled UI React](https://www.untitledui.com/react) components. The full design is in [DESIGN.md](DESIGN.md). How the frontend moved to Untitled UI is in [UI-TRANSFORMATION-REPORT.md](UI-TRANSFORMATION-REPORT.md).

## Layout

- A sidebar grouped into Customer and Operations, which collapses to an icon rail. Below 1024 px it becomes a menu.
- Every page opens with a header: the title, one line of context, actions, and the mode badge.
- Workspace: a centred conversation with a docked composer, plus an account panel on the right at 1280 px and wider (a slide-out on narrower screens). The trace opens in a slide-out.

## Pages

| Page | Who it's for | What it shows |
|---|---|---|
| Workspace | Customer | Welcome and suggested questions, the conversation, live investigation steps, financial evidence cards, policy citations, approval in a dialog, the account panel, and the trace slide-out |
| Personal Agent | Customer | Issues a read-only grant, runs a question as the personal agent, and shows the delegation flow. The agent's approval attempt is blocked. |
| Agent Runs | Operator | Run history with outcome filters and search, plus each run's trace and Retrieval Inspector |
| Evaluations | Operator | The latest agent eval against targets and the baseline, failed cases, and the retrieval eval |

## Rules the UI follows

- A badge on every page shows the mode: UI mock, Fixture mode or Live model. It comes from the backend (`GET /v1/meta`), not from a setting in the UI.
- Every amount, date and status comes from a record a tool returned, parsed once in `features/financial/records.ts`. The model never chooses components or sends markup.
- Account evidence and policy evidence look different. Customers never see retrieval ranks or scores; operators see them in the Retrieval Inspector.
- The trace shows real tool names, status, duration, inputs and outputs. It never shows the model's private reasoning.
- Approval needs an explicit confirmation in a dialog. The dialog states the action, reason, effect and expiry.
- Errors show the real API message, with its code and request ID.

## How it is checked

- Playwright suites run against the UI mock (9 tests), against the real stack in fixture mode (6 tests), and as a screenshot matrix at 1920, 1440, 1280, 768 and 390 px (`VIEWPORTS=1`).
- Screenshots: `docs/screenshots/before/` (before the redesign) and `docs/screenshots/after/`.
