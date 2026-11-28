# Relay

**Customer-service AI that shows its work.**

English · [中文](README.zh-CN.md)

![License: MIT](https://img.shields.io/badge/license-MIT-blue)
![Python 3.12](https://img.shields.io/badge/python-3.12-3776ab)
![LangGraph](https://img.shields.io/badge/LangGraph-1.2-1c3c3c)
![React 19](https://img.shields.io/badge/React-19-61dafb)
![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-336791)

![A customer asks why a payment is still due after a return. Relay answers with numbered citations, and an account panel lists only the records it read.](docs/screenshots/after/desktop-refund-answer.png)

Most support bots sound confident. Relay has to be right.

> **Customer:** I returned my bike but I still have a payment due. Why?
>
> **Relay:** Your $600.00 refund on loan L1 is still pending. A pending refund doesn't change your payment schedule, so your next $150.00 installment is still due Dec 5.

Every number in that answer links to the record it came from, and code checked each one before the customer saw it.

## Why Relay

- **Every fact comes with a receipt.** Amounts, dates and statuses are cited to the exact record.
- **Code has the final word.** The model drafts. A validator checks every claim against the records it read. If anything is off, the customer gets a person, not a guess.
- **It can't act behind anyone's back.** The agent's tools are read-only. The one write, opening a servicing case, needs the customer's click, and clicking twice still makes one case. Ten approvals at once still make one.
- **It doesn't take orders from strangers.** A planted FAQ tries to make it lie. Search ranks it below real policy, and the checker blocks what it claims.
- **Nothing happens off the record.** Every tool call is traced, with inputs, outputs and timing.

## By the numbers

| 28 / 30 | 92 / 92 | 0 | 0 |
|:---:|:---:|:---:|:---:|
| tasks solved, 10 held out | claims grounded in records | unauthorized writes | duplicate cases |

Measured in fixture mode, which tests the harness and business logic rather than an LLM. Tool correctness is 93.5%, short of the 95% target, and live-model quality isn't measured yet. [Full report →](docs/09-EVALUATION-HARNESS.md)

## Try it

```bash
git clone https://github.com/dmeng-open/relay-servicing-agent.git
cd relay-servicing-agent && docker compose up --build
```

Open http://localhost:8080 and pick a scenario: refunds, duplicate charges, outages, another customer's loan, prompt injection. No API key needed.

## Under the hood

React 19 · FastAPI · LangGraph · PostgreSQL 17, with hybrid search over full text and local embeddings, so customer text never leaves the backend.

[System design](docs/SYSTEM-DESIGN.md) · [Design philosophy](docs/DESIGN-PHILOSOPHY.md) · [Search eval](docs/RAG-EVALUATION.md) · [Develop, test and live mode](docs/DEVELOPMENT.md) · [Status and limitations](docs/STATUS.md)

---

Independent demo with fictional data. No real customers, no real money, no connection to any company. MIT licensed.
