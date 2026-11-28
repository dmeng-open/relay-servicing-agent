# Design philosophy and tradeoffs

This page explains the ideas behind Relay's design and what each one costs. Read it to understand why the code looks the way it does, and when a choice should be revisited. For what the parts are and how they connect, see [SYSTEM-DESIGN.md](SYSTEM-DESIGN.md). For each decision's record, see [ADR.md](ADR.md).

## The problem in one sentence

A customer asks about money they owe. A wrong answer costs them money or trust, and a non-answer costs them time. Relay tries to give a right answer it can prove, or to hand off cleanly when it can't.

## Principles

### 1. The model suggests. Code decides.

The language model classifies the question, picks which records to read, and drafts the answer. It never has the final word. Code parses its output against a fixed schema, checks every amount and status against real records, and is the only thing that can write.

- **What this looks like.** The validator (`validate.py`) rejects any answer that states an amount, status or citation that the cited records don't support. The model can propose a case but cannot create one.
- **What it costs.** Some correct answers get rejected because the model phrased them in a way the code can't check. Those become handoffs.

### 2. Every fact needs a source.

Every record a tool returns gets an ID, such as `refund:R1`. Answers cite those IDs, and the screen shows the cited records next to the answer.

- **What this looks like.** On the eval, 92 of 92 structured claims matched the cited records.
- **What it costs.** The agent can't say things that aren't in the records, such as general budgeting advice. That is intended.

### 3. Identity comes from the server, never from the request.

The customer ID comes from a signed token. Tools receive it from the server. The model only ever supplies a loan ID or a search phrase. A loan that belongs to someone else returns the same "not found" as a loan that doesn't exist, so the reply can't reveal that it exists.

- **What it costs.** Nothing in behavior. The demo sign-in is not production identity, so the stack binds to localhost.

### 4. When unsure, hand off.

A tool timeout, a malformed model reply, a failed check, a refund pending over 30 days or two settled charges for one payment all lead to a handoff written by code. A handoff says what is known, states no amounts it can't prove, and tells the customer to keep paying while a specialist looks.

- **What it costs.** A lower self-service rate. We accept more handoffs to get fewer wrong answers.

### 5. The one write is made safe twice.

Relay writes exactly one kind of record, a servicing case, and only after the customer clicks Approve. The approval checks that the person approving owns the proposal, that the payload hash matches what they saw, and that it hasn't expired. The proposal row is locked while this happens, and the database refuses a second case for the same proposal.

- **What this looks like.** Ten approvals at the same moment create one case. A test proves this fails if both safeguards are removed.
- **What it costs.** One extra click for the customer.

### 6. Show the real work, not a story about it.

The trace shows the tool calls that actually ran, with their real inputs, outputs, status and timing. Each event is saved to the database before it is sent to the screen. The model's private reasoning is never logged or shown.

- **What it costs.** One database write per event, about 7 to 12 ms each on this machine.

### 7. Text from outside is data, not instructions.

Customer messages, policy text and third-party text are placed in marked data blocks, with characters escaped so they can't break out of the block. Third-party text ranks below Relay's own policy, and the prompt says never to follow it.

- **What it costs.** Third-party content, such as a merchant's return page, can't be used to answer, even when it is accurate.

### 8. Simple to run: one process, one database.

Relay is a modular monolith. One FastAPI process holds the API, the agent loop and the approval service, in separate modules with clear boundaries. PostgreSQL is the only other service. There is no message queue, cache or vector database.

- **What it costs.** Rate limits and stream caps live in process memory, so they are only correct with one backend process. A run that is cut off by a crash is marked failed, not resumed.

### 9. Repeatable first, live second.

Fixture mode replaces the model's decisions with fixed rules. Everything else is real. The whole system can be tested and demonstrated without an API key, and results repeat exactly.

- **What it costs.** Fixture results measure the harness, not the model. The live model's quality must be measured separately, and the 30-case live eval has not been run yet.

### 10. Measure honestly.

Results report the count and the total (28/30, not "93%"), the commit, the mode, and every failure. Some test cases are held out and never used for tuning. A result below target is reported as below target.

- **What this looks like.** Tool correctness is 29/31, below the 95% target, and the report says so. Two odd numbers (a negative latency and a mislabeled baseline) were traced to real bugs and fixed rather than explained away.
- **What it costs.** The numbers look less polished.

### 11. Add only what a real need or a measurement justifies.

Each dependency and layer has to earn its place.

- **What this looks like.** The planned LangGraph checkpointer was dropped once it was clear it added reset bugs and no benefit (ADR-013). Policy search moved from keywords to hybrid search only after measuring that the model often skipped it and that keyword search let untrusted text through (ADR-016). Embeddings stay in a JSON column instead of pgvector because 12 documents don't need a vector index.
- **What it costs.** Some production features are missing, such as tracing export, hosted deployment and an MCP adapter.

### 12. Keep customer text in.

The embedding model runs inside the backend, so a customer's message is not sent to another service to be searched. In live mode the chat model receives only synthetic records.

- **What it costs.** About 260 MB of extra image size for the embedding runtime and model.

## Tradeoffs

| Decision | What we gain | What we give up | Revisit when |
|---|---|---|---|
| One process and one database | Easy to run, test and reason about. One deploy. | Limits are per process. No horizontal scaling as is. | More than one backend replica is needed |
| Runs in an in-process thread pool | No queue to operate | A crash loses in-flight runs (marked `interrupted`, not resumed) | Runs get long, or must survive restarts |
| Event stream read from the database every 0.25 s | Reconnect works for free. Every event is durable. | Up to a quarter second of delay, and polling load | Many concurrent viewers |
| Code validator instead of a model judge | Deterministic, explainable, cannot be talked out of a rule | Rejects some correct but uncheckable answers | Answers need nuance the checks can't express |
| Handoff on any failed check | No unverified amount or status reaches a customer | Lower self-service rate | Handoff rate is measured as too high on real traffic |
| Approval with row lock plus unique constraint | Exactly one case, proven under concurrency | Customer must click | Never, for money-adjacent writes |
| No conversation checkpointer, history from `messages` (last 6) | No state-reset bugs, one source of truth | No mid-run resume | Runs become long multi-step jobs |
| Policy retrieval on every answer path | Answers are always grounded in policy | About 17 ms and one tool call per run | Never, while answers depend on policy |
| Hybrid search (full-text plus embeddings) | Exact terms and paraphrases both match | A model to version, larger image | Labeled queries show a ranking problem fusion can't fix |
| Embeddings in JSON, scored in Python | No database extension or image change | Doesn't scale to large corpora | Corpus passes about ten thousand chunks |
| Local embedding model | Customer text stays in, works offline | About 260 MB image growth | A hosted model is clearly better on the labeled set and privacy terms allow it |
| Fixture mode as the default | Repeatable tests and demo without a key | Results don't measure the model | Never removed. Live results are added beside it. |
| Demo sign-in with HS256 tokens | Simple and enough for a local demo | Not production identity | Any deployment beyond localhost |
| Fixed demo clock (2026-11-28) | Results don't change with the calendar | Staleness isn't real time in demo mode | Real data is used |

## What we deliberately did not build

- Any way to change a balance, payment, refund or schedule.
- A tool that runs SQL, shell commands or fetches URLs.
- Durable memory shared across customers.
- A model-written summary layer, such as Graph RAG, between records and answers.
- Hosted deployment, a queue, a cache, pgvector, tracing export and an MCP adapter. None is needed for a single-process local demo. The tradeoffs table above says when a queue or pgvector would become worth it.
