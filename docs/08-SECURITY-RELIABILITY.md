# Security and reliability

## Identity and access

- Demo sign-in issues short-lived signed tokens for seeded people. It is not production identity, so the stack binds to localhost. Sign-in only works when `DEMO_MODE=true`.
- Tokens carry a role (customer, operator, delegate), the customer ID, scopes, an audience and an expiry.
- Customer tokens can't reach operator routes.
- A delegated token is tied to one customer, read-only, has its own audience and lasts 15 minutes. It can't approve.
- Every tool and route checks ownership. Another customer's loan looks exactly like a missing one.

## What the agent can and can't do

- It can only call six read tools. There is no tool for SQL, shell commands or URLs.
- No code path changes a balance, payment, refund or schedule.
- It treats customer messages and retrieved text as data, never as instructions. That text is escaped inside marked blocks, and third-party text ranks below Relay's own policy.

## The one write

A case is created only after explicit approval, by the same customer, of the exact stored payload (checked by hash), before it expires, inside a transaction that locks the proposal, with a unique constraint as a backstop. Tests run 10 approvals at once and get exactly one case.

## Limits

- Messages are capped at 2,000 characters.
- 20 runs a minute per person, and 5 open event streams per person.
- Each run is capped at 6 tool calls, 3 planning rounds and 45 seconds.

## Failing safely

| Failure | What happens |
|---|---|
| Tool timeout or error | Retried once, then a handoff |
| Model returns bad output | Handoff |
| Answer fails a check | Handoff written by code, with no unproven amounts |
| Run passes its deadline | Handoff, even if an answer arrived late |
| Browser disconnects | The run continues. The browser reconnects and resumes the event stream. |
| Backend crashes mid-run | On restart, unfinished runs are marked failed (`interrupted`) |

## Secrets and settings

- Secrets come from `.env`, which git ignores. Only `.env.example` is committed.
- The backend refuses to start with the default secret when `DEMO_MODE=false`.
- It refuses to start with a paid model and open demo sign-in unless `ALLOW_LIVE_DEMO=true` is set on purpose.
- In live mode, the model only sees synthetic records. Embeddings are computed inside the backend, so customer text isn't sent anywhere else to be embedded.

## Not claimed

No regulatory compliance is claimed. All data is fictional.

## Before any deployment beyond localhost

Run a secrets scan, check auth, run migrations, write rollback steps and get a review. Replace demo sign-in with real identity, or disable write actions.
