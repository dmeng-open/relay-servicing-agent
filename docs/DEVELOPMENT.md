# Development and testing

```bash
docker compose up -d db                      # PostgreSQL on 127.0.0.1:5433
cd backend
uv sync
uv run alembic upgrade head
uv run python -m app.db.seed                 # safe to run again
uv run uvicorn app.main:app --port 8000      # API on :8000
cd ../frontend
npm ci
npm run dev                                  # UI on :5173, sends /v1 to :8000
```

`VITE_RELAY_ADAPTER=mock npm run dev` runs the UI on a scripted mock with no backend (badge: "UI MOCK"). The first backend start downloads the 65 MB embedding model into `backend/.cache/`. The Docker image already contains it.

| Check | Command | Last result |
|---|---|---|
| Backend tests | `cd backend && uv run pytest -q` | 82 passed |
| Backend lint, format, types | `uv run ruff check . && uv run ruff format --check . && uv run mypy app evals` | clean |
| Frontend types, lint, build | `cd frontend && npm run typecheck && npm run lint && npm run build` | clean |
| Browser tests, UI mock | `cd frontend && RELAY_ADAPTER=mock npx playwright test e2e/ui-mock.spec.ts` | 9 passed |
| Browser tests, real stack (fixture mode) | `cd frontend && E2E_BASE_URL=http://localhost:8080 npx playwright test e2e/real-stack.spec.ts` | 6 passed |
| Smoke test (fixture mode) | `python scripts/smoke.py --base http://localhost:8080 --state smoke.json` | 13 checks passed |
| Agent eval | `cd backend && uv run python -m evals.run --mode fixture` | see [09-EVALUATION-HARNESS.md](09-EVALUATION-HARNESS.md) |
| Retrieval eval | `cd backend && uv run python -m evals.retrieval` | see [RAG-EVALUATION.md](RAG-EVALUATION.md) |

Tests and evals need PostgreSQL on 127.0.0.1:5433. They create their own `relay_test` and `relay_eval` databases. The real-stack browser tests and the smoke test expect fixture mode, because they check exact answers.


## Live mode

1. Copy `.env.example` to `.env` and set `OPENAI_API_KEY`, `MODEL_PROVIDER=openai` and `MODEL_NAME`.
2. Set `ALLOW_LIVE_DEMO=true`. Demo sign-in is open to anyone who can reach the port, so the backend refuses to start with a paid model without it. Keep the stack on localhost.
3. Run `docker compose up --build -d`. The badge changes to Live model.
4. To measure it: `cd backend && uv run python -m evals.run --mode live`. This makes paid API calls.
