# Status

**Where things stand.** Phases 0 to 8 are done. Phase 8 added hybrid policy search ([RAG-EVALUATION.md](RAG-EVALUATION.md)). Not built: MCP adapter, pgvector, hosted deployment.

**Last verified.**
- `docker compose up --build` serves http://localhost:8080 at database migration `af1c042720cf`.
- Backend: 79 tests pass, including the check that [SYSTEM-DESIGN.md](SYSTEM-DESIGN.md) names every part of the system.
- Browser tests: 6 on the UI mock, 6 on a fresh fixture-mode stack.
- Fixture eval (latest report): agent 28/30, baseline 0/30.
- Retrieval eval: the right policy in the top 2 for 12 of 14 held-out queries. The planted third-party FAQ in the top 2 for 0 of 30.
- Details: [BUILD-LOG.md](BUILD-LOG.md), Phase 8.

**Open items.**
- The 30-case live eval hasn't been run. It makes paid model calls and needs approval. Live mode works for single questions (5 tried on 2026-11-28).
- Tool correctness is 29/31, below the 95% target.

**To pick up again.**
1. `docker compose up -d db`.
2. Read the latest section of [BUILD-LOG.md](BUILD-LOG.md), then "Not met or not verified" in [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md).
3. For live results, set the key in `.env`, then run `cd backend && uv run python -m evals.run --mode live`.
