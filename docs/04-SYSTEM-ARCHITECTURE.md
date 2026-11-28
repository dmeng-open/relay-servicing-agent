# Architecture

The full diagram, with every part, is in [SYSTEM-DESIGN.md](SYSTEM-DESIGN.md). This page is the short version.

```mermaid
flowchart LR
    UI["React app"] --> WEB["nginx: same origin"]
    EXT["Personal agent"] --> WEB
    WEB --> API["FastAPI"]
    API --> AUTH["Auth and scope checks"]
    AUTH --> G["Agent loop (LangGraph)"]
    G --> R["Policy retrieval (hybrid)"]
    G --> T["Typed read tools"]
    T --> D["Domain code"]
    D --> DB[("PostgreSQL")]
    R --> DB
    G --> V["Validator"]
    API --> A["Approval service"]
    A --> DB
    G --> TR["Trace events"]
    TR --> DB
```

## Shape

- One backend process and one database. No Kafka, Redis or Kubernetes.
- Code layout: `frontend/src/{app,api,components,features}`, `backend/app/{api,agent,domain,security,db}`, `backend/tests`, `backend/evals`, and `docker-compose.yml` at the root.
- SQLAlchemy and Alembic for the database.
- The browser gets live progress over SSE. Every event is saved first, so a reconnect picks up where it left off.
- No database transaction is held open while the model is thinking.
- Frontend types are generated from the backend's OpenAPI file. A backend test fails if the committed copy is out of date.
- A provider adapter lets the same loop run on fixed rules (fixture mode) or on OpenAI (live mode).

## Where the build differs from the original plan

- **No LangGraph checkpointer.** Conversation history is read from the `messages` table instead (last 6 messages). See ADR-013.
- **Hybrid policy search runs on every answer path,** not only when the model asks. See ADR-016.
- **Tracing is local only.** OpenTelemetry and Langfuse export were optional and were not built.
