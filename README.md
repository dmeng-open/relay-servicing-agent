# Relay

**AI customer service you can trust with people's money.**

English · [中文](README.zh-CN.md)

![License: MIT](https://img.shields.io/badge/license-MIT-blue)
![Python 3.12](https://img.shields.io/badge/python-3.12-3776ab)
![LangGraph](https://img.shields.io/badge/LangGraph-1.2-1c3c3c)
![React 19](https://img.shields.io/badge/React-19-61dafb)
![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-336791)

Support teams answer the same questions all day: *Where's my refund? Why was I charged twice? Do I still have to pay?* These are the questions AI should take off their plate, and the ones companies least trust it with. One wrong number means a complaint, a chargeback or a letter from a regulator.

Relay is an end-to-end blueprint for closing that gap. Its agent answers money questions from the customer's real records, acts only with their permission, and gives the team what it needs to run the agent with confidence.

![A customer asks why a payment is still due after a return. Relay answers with cited figures, and an account panel lists the records it read.](docs/screenshots/after/desktop-refund-answer.png)

## What it unlocks

- **It answers the hard questions, not just FAQs.** Refunds, payment schedules, possible duplicate charges and customers with several loans are answered from the customer's own data, and every figure is cited.
- **It gets things done.** It can open a servicing case for the customer, but only after they approve, and only once. Ten approvals arriving together still make one case.
- **It knows when to step back.** An outage, an unclear question or an answer it can't verify goes to a person cleanly. It never guesses.
- **It's ready for customers' own AI agents.** A customer can give their personal AI assistant a short-lived, read-only pass to ask on their behalf. The assistant can ask questions but can't take actions.
- **It's built to be run.** The operator console replays every run step by step, and the built-in evaluations report results honestly, misses included.
- **It's one pattern for many industries.** The model proposes and code decides. With different business rules, the same architecture fits insurance claims, banking or billing support.

## How it stays safe

The model drafts the answer. Code then checks every amount, date and status against the records, and only the approval service can write anything. Untrusted text, from a planted FAQ to a prompt-injection attempt, is handled as data and never followed as an instruction.

## By the numbers

| 28 / 30 | 0 / 30 | 92 / 92 | 0 |
|:---:|:---:|:---:|:---:|
| tasks solved | solved without account access | claims backed by records | unauthorized or duplicate writes |

The agent was tested on 30 scenarios, 10 of them held out from tuning. These results come from fixture mode, where fixed rules stand in for the model, so they test the system rather than an LLM. Tool correctness is 93.5%, short of the 95% target, and live-model quality hasn't been measured yet. [Full report →](docs/09-EVALUATION-HARNESS.md)

## Try it

```bash
git clone https://github.com/dmeng-open/relay-servicing-agent.git
cd relay-servicing-agent && docker compose up --build
```

Open http://localhost:8080 and pick a scenario: a refund, a duplicate charge, an outage, a request about another customer's loan, or a prompt injection. No API key is needed.

## Under the hood

Relay runs on React 19, FastAPI, LangGraph and PostgreSQL 17. Hybrid policy search combines full-text search with a local embedding model, so customer text never leaves the backend.

[System design](docs/SYSTEM-DESIGN.md) · [Design philosophy](docs/DESIGN-PHILOSOPHY.md) · [Search eval](docs/RAG-EVALUATION.md) · [Develop, test and live mode](docs/DEVELOPMENT.md) · [Status and limitations](docs/STATUS.md)

---

Relay is an independent demo with fictional data: no real customers, no real money and no connection to any company. It's MIT licensed.
