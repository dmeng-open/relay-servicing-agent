# Acceptance criteria

A box is checked only when there is evidence from a real run. The evidence for each box is in [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md).

- [x] The UI works at desktop and mobile sizes, by keyboard, shows real errors, and labels the mode (mock, fixture or live).
- [x] The refund journey uses real backend tools and cites evidence. Duplicate-payment uncertainty is handled.
- [x] No customer can see another customer's data. A delegated token cannot approve.
- [x] Case approval is explicit, expires, and creates one case even when approved many times at once.
- [x] Tool and model timeouts end in a safe handoff. No money ever moves.
- [x] Traces record the calls that really ran.
- [x] There is a 30-case dataset and a real measured report. Fixture and live results are kept apart.
- [x] Typecheck, lint, build, backend tests and browser tests have been run.
- [x] A fresh Compose stack starts, the README reproduces the demo, and no secrets are committed.
- [x] Known gaps are written down.
- [x] The P1 delegated endpoint is built.

## Not met or not yet verified

- Tool correctness is 29/31 (93.5%), below the 95% target.
- The 30-case live eval has not been run. Live mode works for single questions.
