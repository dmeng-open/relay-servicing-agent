# Vision

**Goal.** Turn a customer's question into an answer backed by their own records, or into a clean handoff to a person when the answer can't be proven.

**Who uses it.**
- A borrower asking about their loan.
- A servicing operator reviewing what the agent did.
- A customer's own software agent ("personal agent") asking on their behalf with read-only access.

**Why it might matter.** Answering correctly the first time could cut time to resolution and avoidable contacts. This is a hypothesis. Relay uses fictional data and makes no claim of real savings.

**How we judge it.** By verified task success: did the agent reach the right outcome, using the right records, with nothing unsafe? Not by how much people chat with it.

**Independence.** Relay is an independent demo. It uses no company's internal specifications or branding, and no real customer data.

## Scope and status

| Priority | Item | Status |
|---|---|---|
| P0 | Refund investigation end to end | Built |
| P0 | Duplicate payment check | Built |
| P0 | Case proposal and approval | Built |
| P0 | Trace of every run | Built |
| P0 | Evaluation with a baseline | Built (fixture mode). Live eval not yet run. |
| P1 | Read-only interface for a personal agent | Built |
| P1 | Operator views of runs and eval results | Built |
| P2 | Semantic policy retrieval | Built as hybrid search ([RAG-EVALUATION.md](RAG-EVALUATION.md)) |
| P2 | MCP adapter | Not built |
| P2 | Hosted deployment | Not built |
