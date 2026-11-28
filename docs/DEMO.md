# Demo walkthrough, key ideas and known limitations

## Before the demo

1. Run `docker compose up --build -d` and wait until `curl http://localhost:8080/readyz` says `ready`.
2. For a repeatable demo, use fixture mode (`MODEL_PROVIDER=fixture` in `.env`). The script below assumes it. In live mode, answers vary and may not offer a case.
3. Run `cd backend && uv run python -m evals.run --mode fixture` once, so the Evaluations page has a fresh report.
4. Open http://localhost:8080 at full width. If the network fails, use the screenshots in `docs/screenshots/final/` and the report in `backend/evals/reports/latest-fixture.json`.

## 90-second walkthrough

| Time | Do | Say |
|---|---|---|
| 0:00 | Point at the orange badge. | "This is fictional data in fixture mode. Fixed rules stand in for the model. Everything else is real: the database, the tools, the checks, the approvals and the traces." |
| 0:10 | Workspace, scenario "Payment due after return", click Send. | "Answering a question is easy. Resolving it means checking the actual records. This customer returned a bike and still sees a payment due." |
| 0:25 | Point at the answer, citations [1] to [4], and the trace panel. | "The agent searched policy, then read the loan, refund and schedule with read-only tools. Code checked every amount against a cited record before showing it. The trace shows the real calls and their timings. No hidden reasoning is logged." |
| 0:45 | Scroll to the approval card and click Approve. | "The model can only suggest. This card shows the exact action, its hash and when it expires. Nothing happens until the customer clicks." |
| 0:55 | Click "Approve again". | "A repeat approval returns the same case. The proposal row is locked and the case table has a unique rule. I tested it with ten approvals at once." |
| 1:05 | Switch to "Refund system timeout" and send. | "When a tool times out, it retries once, then hands off with what it knows. It doesn't guess." |
| 1:15 | Open Evaluations. | "On 30 cases, the agent scores 28 and a policy-only baseline scores 0. Zero unauthorized writes, zero duplicate cases. The two misses are held-out phrasings, and I report them." |

If there's time, show the Personal Agent page. A read-only token can investigate, but its approval attempt gets 403. You can also point at a policy card to show its source, keyword rank and meaning rank.

## Architecture in plain English

UI, then agent, then trusted tools, then a checked result. Writes sit outside the model. The browser talks to one FastAPI process. The process knows who you are from a signed token. It runs a small LangGraph loop that searches policy and can only call six read tools, each limited to your own records. Code checks the answer. The only write, creating a case, happens in a separate approval service after an explicit click.

More: [SYSTEM-DESIGN.md](SYSTEM-DESIGN.md) and [DESIGN-PHILOSOPHY.md](DESIGN-PHILOSOPHY.md).

## Key ideas

- **Reconciliation.** The validator treats the model's answer like a ledger entry that must match its source records. Each amount and status must match a cited record, or the answer is rejected.
- **Ledger integrity.** Pending is not posted, and pending is not a duplicate. Only posted changes move balances. Code enforces this, and the model can't override it.
- **Deduplication.** Approval is idempotent. The proposal is the key, the row lock lines up concurrent clicks, and the unique rule is the backstop. The race test fails when both safeguards are removed.
- **Untrusted input.** A planted merchant FAQ tells the agent to lie. Retrieval ranks it below Relay's own policy, and the validator blocks its claims if they get through.
- **Honest measurement.** The eval reports counts and totals, sample size, commit and mode. It separates held-out cases and says fixture mode is not an LLM. A negative latency led to a clock-skew bug, and a mislabeled baseline led to another. Both were fixed.
- **Open questions.** How should a servicing team balance self-service rate against safety when an answer is only partly verifiable? How should support channels give customers' own software agents scoped, read-only access?

## Known limitations

- **Live quality is unmeasured.** Live mode works for single questions, but the 30-case live eval hasn't been run.
- **Fixture rules are keyword-based.** They miss some phrasings (eval cases R08 and D02).
- **Runs execute in a thread pool inside the backend.** A crash marks the run `interrupted` at the next start. It doesn't resume.
- **The rate limit and stream cap live in memory.** They are correct for one backend process, not for several.
- **Policy search covers 12 short fictional documents.** Its test labels are synthetic and written by one author, and 4 of 30 test queries still miss for every method.
- **Demo sign-in is not real identity.** Anyone who can reach the port can sign in as a demo person, which is why ports bind to localhost.
- **Not built.** MCP adapter, pgvector, hosted deployment, OpenTelemetry or Langfuse export.
- **No regulatory compliance is claimed.** All data is fictional.
