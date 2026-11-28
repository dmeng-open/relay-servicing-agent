# Deployment

Relay runs locally with Docker Compose. There is no hosted deployment.

## Services

| Service | What it is | Notes |
|---|---|---|
| `db` | PostgreSQL 17 | Port `127.0.0.1:5433`. Data in the `relay-db` volume. Health check. |
| `migrate` | One-off job | Runs Alembic migrations, then the seed. Exits when done. |
| `backend` | FastAPI | Runs as a non-root user (uid 10001). Health check on `/readyz`. Contains the embedding model and runs offline. |
| `web` | nginx | Port `127.0.0.1:8080`. Serves the UI and proxies `/v1` on the same origin. Adds security headers. |

Each service waits for the one before it to be healthy or finished. Ports bind to localhost only. Change them with `RELAY_DB_PORT` and `RELAY_WEB_PORT`.

## Settings

Copy `.env.example` to `.env`. Never commit `.env`.

| Variable | Default | Meaning |
|---|---|---|
| `MODEL_PROVIDER` | `fixture` | `fixture` for fixed rules, `openai` for live |
| `MODEL_NAME` | `gpt-4.1-mini` | Live model name |
| `OPENAI_API_KEY` | empty | Needed for live mode only |
| `DEMO_MODE` | `true` | Enables demo sign-in and the fixed demo clock |
| `ALLOW_LIVE_DEMO` | `false` | Must be `true` to use a paid model while demo sign-in is open |
| `AUTH_SECRET` | dev value | At least 32 characters. Must be private when `DEMO_MODE=false`. |
| `POSTGRES_PASSWORD` | `relay-local-only` | Database password |

Set inside Compose or the image: `DATABASE_URL`, `ALLOWED_ORIGINS`, `EMBEDDING_CACHE_DIR`, `HF_HUB_OFFLINE`.

## Commands

| Task | Command |
|---|---|
| Start | `docker compose up --build -d` |
| Health | `curl http://localhost:8080/healthz` and `curl http://localhost:8080/readyz` |
| Logs | `docker compose logs -f backend` |
| Stop (keeps data) | `docker compose down` |
| Smoke test | `python scripts/smoke.py --base http://localhost:8080 --state smoke.json` |
| Check data survives a restart | `docker compose down && docker compose up -d`, then the smoke test with `--after-restart` |
| Reset | `docker compose down -v`. **This deletes the database, including all runs and cases.** |

## Verified

A fresh Compose project with an empty volume starts, migrates, seeds, passes all 13 smoke checks, and keeps its data after a restart. The real-stack browser tests pass against it.

## Rollback

Each phase is a local git commit. Check out the last good commit and run `docker compose up --build -d`. Migrations only add things. To go back to an older schema, run `uv run alembic downgrade <revision>` before switching code. `docker compose down -v && docker compose up --build` always works, and it deletes data.

## Hosted deployment

Not done. It needs a chosen provider, credentials and a budget, plus access control, TLS, managed secrets and real identity. Nothing is pushed or exposed publicly without approval.
