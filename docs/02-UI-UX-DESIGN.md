# UI and UX

The UI was built first, against a scripted mock of the API, then wired to the real backend. It uses React, Vite, TypeScript and Tailwind.

## Look

Neutral slate, white surfaces, teal accents, accessible contrast, consistent spacing and visible keyboard focus. No heavy gradients.

## Layout

- A 220 px sidebar for navigation.
- The main conversation in the middle.
- A 360 px trace inspector on the right, which can be hidden. On mobile (390 px) it becomes a drawer, and the sidebar becomes a menu.

## Pages

| Page | Who it's for | What it shows |
|---|---|---|
| Workspace | Customer | Scenario picker, who you're signed in as, the conversation, cited evidence cards, the approval card, the message box, live progress, cancel, and error and empty states |
| Agent Runs | Operator | Recent runs and each run's full trace |
| Evaluations | Operator | The latest eval report, the same numbers as the JSON report |
| Personal Agent | Customer | Issues a read-only token and runs a question as the personal agent. Its approval attempt is refused. |

## Rules the UI follows

- A badge on every page shows the mode: **UI MOCK**, **FIXTURE MODE** or **LIVE MODEL**. It comes from the backend (`GET /v1/meta`), not from a setting in the UI.
- The trace shows real tool names, status, duration, inputs and outputs. It never shows the model's private reasoning.
- The approval card shows the exact action, its details, the payload hash and when it expires.
- Evidence cards show the record's fields. Policy cards also show their source (Relay policy or third-party), keyword rank and meaning rank.
- Errors show the real API message and its request ID.

## How it is checked

- Playwright tests run at 1440 px and 390 px, against both the mock and the real stack. They cover the main journeys, the mobile drawer and menu, the skip link, keyboard focus and Enter to send.
- Screenshots from those runs are in `docs/screenshots/` (one folder per phase).
