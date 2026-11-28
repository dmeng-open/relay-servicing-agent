# Relay documentation

Start with the [project README](../README.md) for what Relay is and how to run it. Then pick the doc that fits your question.

## Understand the system

| Doc | Read it to learn |
|---|---|
| [SYSTEM-DESIGN.md](SYSTEM-DESIGN.md) | Every part of the system and how they connect, with diagrams, the API routes, trust boundaries and a glossary |
| [DESIGN-PHILOSOPHY.md](DESIGN-PHILOSOPHY.md) | The 12 principles behind the design and the tradeoffs they cost |
| [RAG-EVALUATION.md](RAG-EVALUATION.md) | Why policy search is hybrid, compared with agentic RAG and Graph RAG, with measured results |

## Product and design specs

| Doc | Topic |
|---|---|
| [00-PROJECT-VISION.md](00-PROJECT-VISION.md) | Goal, users, scope and what is built |
| [01-PRODUCT-REQUIREMENTS.md](01-PRODUCT-REQUIREMENTS.md) | The customer journeys |
| [02-UI-UX-DESIGN.md](02-UI-UX-DESIGN.md) | Layout, pages and UI rules |
| [DESIGN.md](DESIGN.md) | The Untitled UI design system as Relay uses it: layout choice, tokens, components, generative financial UI |
| [UI-MIGRATION-PLAN.md](UI-MIGRATION-PLAN.md) | How each old component maps to Untitled UI, and the task plan |
| [03-DOMAIN-DESIGN.md](03-DOMAIN-DESIGN.md) | The fictional customers, servicing rules and case lifecycle |
| [04-SYSTEM-ARCHITECTURE.md](04-SYSTEM-ARCHITECTURE.md) | Architecture in brief |
| [05-AGENT-DESIGN.md](05-AGENT-DESIGN.md) | The agent loop, tools, limits and the answer checker |
| [06-DATA-MODEL.md](06-DATA-MODEL.md) | Tables, columns and database rules |
| [07-API-CONTRACT.md](07-API-CONTRACT.md) | Requests, responses, errors and events |
| [08-SECURITY-RELIABILITY.md](08-SECURITY-RELIABILITY.md) | Access control, the one write, limits and failure handling |
| [09-EVALUATION-HARNESS.md](09-EVALUATION-HARNESS.md) | The two evals, their metrics and latest results |
| [10-IMPLEMENTATION-PLAN.md](10-IMPLEMENTATION-PLAN.md) | Build phases and their status |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Local dev setup, and every test and eval command |
| [11-DEPLOYMENT.md](11-DEPLOYMENT.md) | Docker Compose, settings, commands and rollback |
| [12-ACCEPTANCE-CRITERIA.md](12-ACCEPTANCE-CRITERIA.md) | Release criteria and what is not yet met |

## Status and evidence

| Doc | Topic |
|---|---|
| [STATUS.md](STATUS.md) | Where things stand and what is open |
| [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md) | The evidence behind each release criterion |
| [DEMO.md](DEMO.md) | A 90-second walkthrough, key ideas and known limitations |
| [UI-TRANSFORMATION-REPORT.md](UI-TRANSFORMATION-REPORT.md) | The Untitled UI redesign: what changed, what was preserved, test results |
| [UI-UX-AUDIT.md](UI-UX-AUDIT.md) | The UI and the hybrid search as they were before the redesign |
| [screenshots/](screenshots/) | UI screenshots from browser test runs. `after/` is the current UI, `before/` is the UI before the redesign, and the other folders are earlier phases. |

## History

These record what happened at the time and are not rewritten.

| Doc | Topic |
|---|---|
| [ADR.md](ADR.md) | Architecture decision records, with superseded ones marked |
| [BUILD-LOG.md](BUILD-LOG.md) | What was built and measured in each phase, including failures |
| [EXECUTION-PLAN.md](EXECUTION-PLAN.md) | The original task plan |
