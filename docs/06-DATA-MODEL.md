# Data model

IDs are UUIDs or fixed fixture IDs (such as `L1`). Times are UTC. Money is whole cents plus a currency. The relationship diagram is in [SYSTEM-DESIGN.md](SYSTEM-DESIGN.md#data-model).

## Tables

| Table | Columns | Written by |
|---|---|---|
| `customers` | id, display_name | Seed |
| `loans` | id, customer_id, merchant, principal_cents, balance_cents, currency, status | Seed |
| `payments` | id, loan_id, amount_cents, currency, status, occurred_at | Seed |
| `refunds` | id, loan_id, amount_cents, currency, status, updated_at | Seed |
| `schedules` | id, loan_id, due_at, amount_cents, currency, status | Seed |
| `policy_documents` | id, version, title, body, tags, trust, embedding, embedding_model, search_tsv (generated) | Seed |
| `conversations` | id, customer_id, created_at | API |
| `messages` | id, conversation_id, role, content, run_id, created_at | Run service |
| `runs` | id, conversation_id, customer_id, actor_id, delegated, message, status, mode, model, cancel_requested, error_code, tokens, started_at, finished_at, result_json, validation_json | Run service |
| `trace_events` | id, run_id, seq, type, payload_json, created_at | Run service |
| `proposals` | id, run_id, actor_id, customer_id, payload_json, payload_hash, expires_at, status, created_at | Run service |
| `cases` | id, proposal_id, customer_id, reason, created_at | Approval service |
| `eval_runs` | id, mode, model, commit, created_at, metrics_json | Eval runner |

Account and policy tables are read-only after the seed.

## Rules the database enforces

- `cases.proposal_id` is unique. One proposal can create at most one case.
- `trace_events (run_id, seq)` is unique. Events have one fixed order.
- One active (queued or running) run per conversation, by a partial unique index.
- `policy_documents.trust` is `first_party` or `third_party`.
- `policy_documents.search_tsv` is a generated full-text column with a GIN index. Title and tags count more than the body.

## Approval in the database

The approval locks the proposal row, checks the actor, hash and expiry, then inserts the case. If two approvals race, the unique constraint stops the second, and it returns the existing case.

## Migrations

All changes are additive Alembic migrations: `b6c260d4badf` (initial), `3c1d15c74f82` (run validation summary), `d67427c736b9` (one active run per conversation), `af1c042720cf` (hybrid policy search). The seed can be run any number of times and leaves the same rows.
