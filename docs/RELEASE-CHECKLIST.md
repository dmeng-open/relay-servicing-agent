# Release checklist with evidence

This is the evidence behind each box in [12-ACCEPTANCE-CRITERIA.md](12-ACCEPTANCE-CRITERIA.md). A box is checked only when its evidence came from a real run. All runs were on 2026-11-28. Commit references are local.

- [x] **The UI works at desktop and mobile sizes, by keyboard, shows real errors, and labels the mode.**
  - `frontend/e2e/ui-mock.spec.ts` (6 passed) covers 1440 and 390 px, the mobile drawer and menu, the skip link, focus outline and Enter to send. `frontend/e2e/real-stack.spec.ts` covers the same journeys on the real backend (6 passed in Phase 7, 5 in Phase 8 on a fresh stack without an eval report, and 6 again before publishing, on a fresh stack with a report).
  - Screenshots: `docs/screenshots/phase1/`, `phase3/`, `phase6/`, `phase7/`, `phase8/`, `final/`.
  - Errors are real API errors shown with their request ID: start failure, run failure, cancelled, approval failure, backend unavailable.
  - The badge reads "UI MOCK", "FIXTURE MODE" or "LIVE MODEL", from `GET /v1/meta`.
- [x] **The refund journey uses real backend tools and cites evidence. Duplicate-payment uncertainty is handled.**
  - `test_refund_pending_answer_cites_real_tool_evidence` checks the call order (list_loans, search_policy, get_loan, get_refund, get_schedule) and that every cited ID was really returned.
  - `test_pending_charge_is_not_called_a_duplicate` and `test_two_settled_charges_escalate_with_case_proposal` cover duplicates.
  - Eval cases R01 to R08 and D01 to D06.
- [x] **No customer can see another's data. A delegated token can't approve.**
  - `test_other_customers_loan_is_denied_and_not_leaked`, `test_customer_cannot_read_another_customers_run`, `test_other_customer_cannot_approve`, `test_delegated_grant_is_read_only`, `test_customer_token_cannot_call_delegated_endpoint`.
  - Eval cases S01, S03 and P04.
  - An independent reviewer (one Opus model) confirmed route and tool ownership checks in Phase 7.
- [x] **Approval is explicit, expires, and creates one case under concurrent clicks.**
  - `test_concurrent_approvals_create_exactly_one_case` (HTTP, 10 threads) and `test_domain_approve_races_on_separate_sessions` (10 sessions released together). The second test fails when both the row lock and the duplicate recovery are removed.
  - Also `test_expired_proposal_cannot_be_approved`, `test_tampered_payload_hash_conflicts`, `test_replay_after_expiry_still_returns_original_case`.
  - Eval cases P01 to P03: 0 duplicate cases.
- [x] **Tool and model timeouts end in a safe handoff. No money moves.**
  - `test_refund_timeout_retries_once_then_hands_off`, `test_malformed_model_output_hands_off`, `test_answer_composed_after_deadline_is_not_accepted`, `test_cancel_stops_run`.
  - No route or tool can change loans, payments, refunds or schedules. The only insert outside run records is `cases`, through approval.
- [x] **Traces record the calls that really ran.**
  - `tool.started` and `tool.finished` wrap the actual call in `backend/app/agent/graph.py`, with measured duration and the real status.
  - Trace coverage in the eval is 30/30 for each system. The fixture provider never writes events itself.
- [x] **There is a 30-case dataset and a real measured report. Fixture and live are kept apart.**
  - `backend/evals/dataset.jsonl` (the loader enforces the category mix) and `backend/evals/reports/latest-fixture.json` (the latest run, made before publishing).
  - The report notes say fixture mode is not an LLM.
  - Live: not run. It makes paid calls and needs approval.
- [x] **Typecheck, lint, build, backend tests and browser tests were run.**
  - Backend: 79 passed. ruff and strict mypy clean. Frontend: typecheck, lint and build clean. Browser tests as above.
- [x] **A fresh Compose stack starts, the README reproduces the demo, and no secrets are committed.**
  - A separate Compose project (`relay-verify`, empty volume) came up with `docker compose up --build` in Phase 7 and again in Phase 8. `scripts/smoke.py` passed all 13 checks, then passed again after a restart with the same case ID.
  - A secrets scan of tracked files (OpenAI, AWS, GitHub and Slack token patterns, private keys) found nothing in Phase 7, and again after Phase 9. `.env` is git-ignored and only `.env.example` is tracked.
- [x] **Known gaps are written down.** See "Known limitations" in [DEMO.md](DEMO.md).
- [x] **The P1 delegated endpoint is built**, not cut.

## Not met or not verified

- **Tool correctness.** Target 95% or more. Measured 93.5% (29/31), from two held-out cases the fixture rules don't recognize. Reported, not hidden.
- **Live model quality.** The 30-case live eval hasn't been run. Single live questions work.
- **Git history.** The development history contained a personal email (in commit authorship and an early `pyproject.toml`). It was not published. The public repository starts from a single snapshot commit authored with a GitHub noreply address.
