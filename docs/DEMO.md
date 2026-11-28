# Demo walkthrough, key ideas and known limitations

## Before the demo

1. Run `docker compose up --build -d` and wait until `curl http://localhost:8080/readyz` says `ready`.
2. For a repeatable demo, use fixture mode (`MODEL_PROVIDER=fixture` in `.env`). The script below assumes it. In live mode, answers vary and may not offer a case.
3. Run `cd backend && uv run python -m evals.run --mode fixture` once, so the Evaluations page has a fresh report.
4. Open http://localhost:8080 at full width (1440 px or wider shows the account panel beside the conversation). If the network fails, use the screenshots in `docs/screenshots/after/` and the report in `backend/evals/reports/latest-fixture.json`.

## 90-second walkthrough

| Time | Do | Say |
|---|---|---|
| 0:00 | Point at the "Fixture mode" badge in the header, then the welcome screen. | "This is fictional data in fixture mode. Fixed rules stand in for the model. Everything else is real: the database, the tools, the checks, the approvals and the traces. Each suggested question maps to something the agent actually handles." |
| 0:10 | Scenario "Payment due after return" is selected. Click Send. | "Watch the steps. Each one appears when the server records that tool call. Nothing here is a canned animation." |
| 0:25 | Point at the answer, the chips 1 to 4, then click chip 1. | "Every fact has a source. Chip 1 is the refund record, and clicking it takes me there. Account records are financial cards. The policy is a quoted passage marked Relay policy. Code checked every amount against these records before showing the answer." |
| 0:40 | Point at the account panel on the right. | "The panel shows only what Relay read in this conversation. It doesn't fetch anything extra." |
| 0:45 | Click "Review and approve", read the dialog, then confirm. | "The model can only suggest. The dialog states the action, the reason and the effect. Nothing happens until I confirm." |
| 0:55 | Click "Approve again". | "A repeat approval returns the same case. The proposal row is locked and the case table has a unique rule. I tested it with ten approvals at once." |
| 1:05 | Click "View trace" and scroll to the Retrieval Inspector. | "For operators: the real tool calls with timings, and the hybrid policy search. Full-text and meaning search each rank every policy, the ranks are fused, and Relay policy sits above third-party text. These ranks are the recorded ones." |
| 1:20 | Open Evaluations. | "On 30 cases, the agent scores 28 and a policy-only baseline scores 0. Tool correctness is below target, and the page says so. The retrieval eval below compares each search method on the same queries." |

If there's time, show the Personal Agent page. A read-only token can investigate. Its approval attempt is blocked with 403, and the flow diagram shows that boundary.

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
