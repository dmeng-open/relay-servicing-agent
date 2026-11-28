# Agent design

## The loop

1. **classify** the question: refund, duplicate, payment or other.
2. **resolve_loan**: list the customer's loans and pick one. Ask if there are several and none is named. Stop if there are none or the named loan isn't theirs.
3. **retrieve**: search policy using the customer's own words. This always runs.
4. **plan**: the model picks which read tools to call.
5. **run_tools**: call them. A failed read is retried once. Then plan again, or move on.
6. **compose**: the model writes a structured answer.
7. **validate**: code checks the answer. If it passes, it's shown. If not, a handoff written by code is shown instead.

The diagram is in [SYSTEM-DESIGN.md](SYSTEM-DESIGN.md#the-agent-loop).

## Limits

6 tool calls, 3 planning rounds, 45 seconds per run, 2 seconds per tool call. All configurable. Hitting any limit ends in a safe handoff.

## Tools

All tools only read data. The server fills in the customer ID. The model can only supply a loan ID or a search phrase.

| Tool | Returns |
|---|---|
| `list_loans()` | The customer's loans |
| `get_loan(loan_id)` | One loan's balance and status |
| `list_payments(loan_id)` | Payments, settled or pending |
| `get_refund(loan_id)` | Refunds on the loan |
| `get_schedule(loan_id)` | The next payment due |
| `search_policy(query)` | The top 2 policy documents |

Every result carries a `source_id`, the time it was read, and its data.

## The answer

The model returns JSON with: `outcome` (answered or handoff), `summary`, `evidence_refs`, `claims`, `next_steps`, `uncertainty` and an optional `propose_case`. A proposal is only a suggestion. Creating the case happens later, in the approval service, after the customer clicks Approve.

## What the validator checks

- Every cited ID is a record read in this run.
- Every structured claim matches the cited record exactly.
- Every dollar amount in the visible text matches an amount in a cited record.
- "Posted", "settled" and "pending" match a cited record's status, unless negated in the same clause.
- "Duplicate" is only used when two settled charges are cited.
- No advice to skip a payment.
- Escalation rules: a stale refund, two settled charges or an outage must end in a handoff.
- A proposed case is for the selected loan, which the customer owns.

## Memory and safety

- History is the last 6 messages of this customer's conversation. There is no memory shared across customers.
- Customer messages and policy text go into marked data blocks and are never treated as instructions. Third-party policy text is labeled and ranks below Relay's own policy.
- The model's private reasoning is never logged.

## Baseline

The policy-only baseline runs the same loop and validator but can't read account data. It shows how much the account tools add.

## CS329Z harness concepts

The course page (https://cs329z.stanford.edu/) was not opened during the build. This maps the concepts named here to the code. It doesn't claim any coursework is complete.

| Concept | Where |
|---|---|
| Tool loop with budgets | `backend/app/agent/graph.py` |
| Retrieval | `backend/app/domain/policy_search.py` |
| State | `backend/app/agent/state.py` |
| Evaluation | `backend/evals/` |
| Safety | `validate.py`, owner-scoped tools, the approval service, delegated scopes |

## Not built

An MCP adapter. The delegated API is plain HTTP and does not claim A2A protocol compliance.
