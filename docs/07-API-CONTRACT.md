# API contract (v1)

The full route list, with who may call each route, is in [SYSTEM-DESIGN.md](SYSTEM-DESIGN.md#api-routes). The machine-readable contract is `frontend/src/api/openapi.json`, generated from the backend. The frontend's types are generated from it.

## Rules for every route

- The caller's identity comes from the token, never from the request body.
- Every route checks that the caller owns what they ask for.
- Something that exists but isn't yours returns 404, the same as something that doesn't exist.

## Errors

Every error has the same shape:

```json
{ "code": "not_found", "message": "...", "request_id": "..." }
```

| Status | Code | Meaning |
|---|---|---|
| 401 | `unauthenticated` | Not signed in, or the token is invalid or expired |
| 403 | `forbidden_scope` | Signed in, but not allowed (wrong role or scope) |
| 404 | `not_found` | Missing, or not yours |
| 409 | `run_in_progress`, `payload_mismatch`, `proposal_expired` | A run is already active in the conversation, or the proposal changed or expired |
| 422 | `invalid_input` | Invalid input |
| 429 | `rate_limited` | Too many runs or open streams |
| 503 | `unavailable` | The database is not ready |

## Main requests

- `POST /v1/conversations/{conversation_id}/runs` with `{ "message": "..." }` returns 202 and `{ "run_id": "..." }`.
- `GET /v1/runs/{run_id}` returns status, mode, model, timing and, when finished, the result: outcome, summary, evidence_refs, next_steps, uncertainty, proposal and clarify_options.
- `GET /v1/runs/{run_id}/events` streams events as SSE. Each event has a sequence number. Send `Last-Event-ID` to resume after a disconnect.
- `POST /v1/proposals/{proposal_id}/approve` with `{ "payload_hash": "..." }` returns `{ "case_id": "...", "status": "CREATED", "replayed": false }`. A repeat returns the same case with `"replayed": true`.
- `POST /v1/delegated/investigations` with `{ "message": "...", "conversation_id": "..." }` (conversation optional) returns 202 and a run ID. It needs the read-only delegated token.

## Events and statuses

- Events: `run.started`, `tool.started`, `tool.finished`, `evidence.added`, `proposal.created`, `run.completed`, `run.failed`. Each is saved before it is sent.
- Run status: `queued`, `running`, `completed`, `failed`. A failed run has an error code such as `cancelled`, `deadline`, `interrupted` or `internal_error`. Approving a proposal is separate from the run finishing.

## Never returned

Card numbers, tokens or the model's private reasoning.

## Additions beyond the original contract

`GET /v1/meta`, the two demo-only routes (`/v1/auth/demo-login`, `/v1/demo/scenarios`), cancel, the operator routes (`GET /v1/runs`, `GET /v1/runs/{run_id}/trace`, `GET /v1/evaluations/retrieval`) and `POST /v1/delegated/grants`. See ADR-015. The retrieval report route was added with the UI redesign and only reads the file the retrieval eval writes.
