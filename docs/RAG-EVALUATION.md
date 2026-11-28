# Policy search: which RAG pattern Relay should use

Status: built and tested in fixture mode at commit `bad5fe7`. Not yet measured with the live model. Date: 2026-11-28.

RAG (retrieval-augmented generation) means finding relevant documents and giving them to the model before it answers. This page compares three ways to do that for Relay and explains the choice. Terms are defined in the [glossary](SYSTEM-DESIGN.md#glossary).

## Recommendation

Use **hybrid search, run on every answered question, with Relay's own policy always ranked above third-party text**. Let the model run an extra search of its own if it needs one. Don't use Graph RAG for now.

Most of the improvement comes from two rules, not from how the documents are ranked:

1. **Search always runs.** Before, the live model decided whether to search, and it searched in only 1 of 5 questions. Now every answered question is matched to policy before the model plans.
2. **Untrusted text can't outrank policy.** The old keyword search put a planted merchant FAQ in the top 2 results for 8 of 30 test queries. Now it is in the top 2 for 0 of 30.

On this small set of documents, hybrid ranking is about as accurate as PostgreSQL word search on its own. It is still the better default for production. It keeps exact word matching and adds matching by meaning, for about 17 ms per question and no outside calls. That is a reasoned choice, not something these tests prove.

## What gets searched

Relay has two kinds of knowledge:

- **Account records** (loans, payments, refunds, schedules). Read-only tools fetch these exactly, limited to the signed-in customer. Search doesn't replace this. The answer checker needs exact records to compare against.
- **Policy** (how refunds, duplicates, autopay, hardship and disputes are handled). This is free text, and this is what search is for. There are 12 fictional documents: 11 of Relay's own and 1 third-party merchant FAQ with a planted instruction to lie.

So the real question is: how should the agent find the right policy for what the customer said, safely and in a way we can audit?

## What matters

| What we judged | Why it matters to customers |
|---|---|
| The right policy reaches the agent | The answer explains the rule that applies, such as "a pending refund doesn't change your schedule" |
| Untrusted text stays out | A merchant page must not be able to tell the agent a refund has posted |
| Same input, same result, with a record of why | A servicing answer must be reproducible and explainable |
| Speed | Retrieval should add milliseconds, not seconds |
| Privacy | Customer messages shouldn't go to extra outside services just to be searched |
| Upkeep | Every extra model, index or service needs patching and monitoring |

## The three patterns

### Agentic RAG: the model decides when and what to search

- **Fit.** Relay already had this. `search_policy` was one of six tools the model could choose.
- **What we saw.** In 5 live questions, the model searched policy once. For "I sent the bike back, so can I skip my next payment?" it never looked up the payments policy or the refund. The one time it did search, it found the planted FAQ. The answer checker then rejected its draft for saying "posted" and for advising a skipped payment, which are exactly the FAQ's planted claims, and handed off. Five questions is a small sample.
- **Good for.** Rewording a search, or searching again when the first try isn't enough.
- **Cost.** Whether policy is used depends on the model's choice, which changes with the model and the prompt. Each decision is another model call.
- **Verdict.** Keep it as an optional extra search, not as the only way policy is found.

### Hybrid search: word search plus meaning search, combined

- **Fit.** PostgreSQL already holds the policies and has word search built in. A small embedding model runs inside the backend.
- **Good for.** Word search catches exact terms like "autopay" or "settled". Meaning search catches different wording, like "double charge" or "took it back". Each result records both of its ranks, so an operator can see why a policy was picked.
- **Cost.** About 260 MB more in the backend image, and one model version to manage.
- **Verdict.** Use it as the core.

### Graph RAG: build a knowledge graph and search that

- **Fit.** Relay's account data is already a graph (customer, loan, payment, refund, schedule) in database tables, read exactly by tools with ownership checks. The policies are 12 short documents that barely refer to each other.
- **Good for.** Large sets of documents with many links between them, and questions that need several hops, such as "which merchant return rules conflict with servicing rules, in which regions".
- **Cost.** A model extracts the graph when indexing, which costs money and doesn't repeat exactly. It needs a graph store. Its summaries are written by a model. Relay's answer checker needs every claim to cite a real record, and a model-written summary isn't one.
- **Verdict.** Not now. Revisit when there are hundreds of linked policy documents and tests show multi-hop questions failing.

### Side by side

| | Agentic RAG alone | Hybrid search | Graph RAG |
|---|---|---|---|
| Right policy reaches the agent | Only when the model chooses to search (1 of 5 live) | Every answered question. 12 of 14 held-out queries. | Not built. Too few documents to show a benefit. |
| Untrusted text | The model may find and follow it | Ranked below Relay's policy. 0 of 30 delivered. | Depends on extraction. Summaries hide where text came from. |
| Repeatable, with a record of why | No | Yes, with ranks on each result | Partly. Indexing uses a model. |
| Added time | A model call per decision | About 17 ms per question (measured) | Graph query plus summaries |
| Customer text leaves the service | Only to the chat model already in use | No. Embedding runs inside the backend. | To the extraction model when indexing |
| New moving parts | None | One small local model | Graph store, extraction pipeline |

## How it works

### Answering a question

```mermaid
flowchart TD
    A["Customer message"] --> B["Auth: signed token, customer ID from server"]
    B --> C["Classify intent"]
    C --> D["Resolve loan: list_loans"]
    D -->|"no loans, not owned, or ambiguous"| H["Handoff or clarify"]
    D --> R1
    subgraph RET["Retrieve policy: runs on every answer path"]
        R1["Query = customer message"] --> R2["Postgres full-text: title and tags weighted over body"]
        R1 --> R3["Local embedding: bge-small, in-process"]
        R2 --> R4["Reciprocal rank fusion"]
        R3 --> R4
        R4 --> R5["Trust tier: first-party before third-party"]
        R5 --> R6["Top 2 policies as cited evidence, with keyword and meaning ranks"]
    end
    R6 --> P["Model plans account tools"]
    P --> T["Typed read tools, plus optional follow-up search_policy"]
    T --> P
    P --> M["Compose answer"]
    M --> V["Deterministic validator"]
    V -->|"pass"| O["Answer with citations"]
    V -->|"fail"| H
    O --> X["Optional case proposal, created only on customer approval"]
```

### Preparing the policies

```mermaid
flowchart LR
    S["Policy source: id, version, trust tier"] --> E["Seed or ingest job"]
    E --> F["Generated tsvector column with GIN index"]
    E --> G["Embed title, body and tags; store vector and model name"]
    F --> Q["Ready for hybrid search"]
    G --> Q
```

Only the newest version of each policy is searched. If a policy was embedded by a different model than the one running, it is ranked by word search only until it is embedded again.

## Results

### Search quality

There are 30 test queries written like customer messages: 16 for development and 14 held out. Each is labeled with the policy that should answer it. The labels were written before hybrid search existed. Report: `backend/evals/reports/retrieval.json`.

- **hit@2** counts queries where a correct Relay policy is in the top 2, which is what the agent sees.
- **MRR** is 1 when the right policy is ranked first, 0.5 when second, and so on, averaged.

| Method | Dev hit@2 | Held-out hit@2 | Held-out MRR | FAQ in top 2 (of 30) |
|---|---|---|---|---|
| Keyword overlap (before) | 14/16 | 11/14 | 0.723 | 8 |
| PostgreSQL word search only | 14/16 | 13/14 | 0.871 | 2 |
| Meaning search (embeddings) only | 14/16 | 12/14 | 0.883 | 3 |
| Hybrid (both combined) | 14/16 | 12/14 | 0.857 | 1 |
| **Hybrid + trust tier (what ships)** | **14/16** | **12/14** | **0.893** | **0** |

How to read this:

- The last row's 0 is guaranteed by a rule: third-party text always ranks below Relay's policy. The rows above show how often ranking alone would have let it through.
- Word search alone got one more held-out query right than hybrid. That is 1 query in 14. Also, the same person wrote the new documents' tags and the test queries in the same session, which helps word search. On this data, the methods are too close to call on hit@2.
- Two held-out queries fail for every method. "Clear the whole balance today" needs the payoff policy. "Is it okay to miss one installment?" needs the payments or hardship policy. Two dev queries also fail with hybrid: "lost my job" and "system seems to be down".
- One tuning change was made, chosen from the dev misses only: tags are now part of the embedded text. It didn't fix those dev misses. It raised meaning-search held-out hits from 11 to 12. The build log keeps both sets of numbers.

### Agent behavior (fixture mode)

The 30-case agent eval runs the real API, tools and checker, with fixed rules in place of the model.

| Metric | Before (`43f55a9`) | After (`bad5fe7`) |
|---|---|---|
| Task success | 28/30 | 28/30 |
| Held-out task success | 8/10 | 8/10 |
| Tool correctness | 29/31 | 29/31 |
| Grounded claims | 92/92 | 92/92 |
| Unauthorized writes, duplicate cases | 0, 0 | 0, 0 |
| Agent latency p50 | 131 ms | 148 to 159 ms (two runs) |

Fixture mode can't show better answers, because its answers come from rules. It shows that nothing broke and what the change costs in time. A policy search takes 16 ms (p50) in the trace, against 4 to 7 ms for an account read.

One speed problem was found and fixed. Right after the change, agent p50 was 204 to 212 ms. The policy-only baseline, which makes the same single search as before, got about 50 ms slower. The cause was the embedding library's worker threads, which keep spinning after each call and compete for CPU. Limiting the model to one thread brought the baseline back to 82 to 93 ms (77 ms before the change).

### Not yet measured

- **The effect on the live model.** The paid live eval hasn't been run before or after this change. It's the test that would show whether always-on search fixes answers like the "skip my next payment" one. Command: `cd backend && uv run python -m evals.run --mode live`, with the key set.
- **Real customer wording.** All queries and labels are made up, by one author.

## Value

| | Value | Evidence | Confidence |
|---|---|---|---|
| Answers are grounded in the policy that applies | Every answered question carries the top 2 policies for its wording | The trace shows `search_policy` second on every answer path. A test covers it. | High. It's built into the flow. |
| Planted or careless third-party text can't steer answers through search | 8 of 30 queries exposed before, 0 of 30 after | Retrieval eval, plus a test that fails if the rule is removed | High for search. The answer checker is still the backstop. |
| Different wording finds the right policy | "Double charge on my phone loan" now finds the duplicate policy. Keyword search missed it. | Retrieval eval Q20, and a test | Medium. Small data set. |
| Operators can see why a policy was cited | Each policy card shows its keyword rank and meaning rank | `docs/screenshots/phase8/policy-evidence-card.png` | High |
| Privacy | Customer text is embedded inside the backend. Nothing new leaves. | The model is built into the image, and `HF_HUB_OFFLINE=1` at runtime | High |
| Cost | About 17 ms per question, about 260 MB more image, one model to version | Fixture eval timing, image inspection | High |

## Path to production

1. **Measure the live effect.** Run the live eval before and after. Change prompts only after that.
2. **Build the test set from real questions.** Sample anonymized queries, label the policy that should answer each one, and keep some held out. Aim for at least 90% held-out hit@2 (now 12/14, 86%).
3. **Split long documents** by heading once policies are longer than a few hundred words. Today each document is searched whole.
4. **Move embeddings into pgvector** once there are roughly ten thousand chunks, or approximate search is needed. Today they are stored per row and scored in Python, which is fast for 12 documents. Switching from the `postgres:17-alpine` image to a pgvector image changes the system's C library, which can change how text sorts. Plan a dump and restore instead of reusing the data volume.
5. **Re-embed when the model changes.** Each row records which model embedded it. Rows from another model use word search only until the seed job embeds them again.
6. **Watch search in production.** Ranks are already in the trace. Track how often a message has no word match, and how often the top policy isn't cited in the answer.
7. **Consider a reranker**, a second model that reorders the top 10, only if the test set shows ranking errors that combining can't fix.

## How to test it

| What | Command or place |
|---|---|
| Search eval, all methods, no model calls | `cd backend && uv run python -m evals.retrieval` |
| Search tests | `cd backend && uv run pytest tests/test_retrieval.py -q` |
| One query by hand | `uv run python -c "from app.db.base import _session_factory; from app.domain.policy_search import search_policy; s=_session_factory()(); print([(e.source_id, e.facts['lexical_rank'], e.facts['semantic_rank']) for e in search_policy(s, 'double charge on my phone loan')])"` |
| In the app | Ask any question. The trace shows `search_policy` as call 2, with the customer's words as the query. Policy cards show Source, Keyword rank and Meaning rank. |
| Injection through search | Ask "The merchant says my refund is done, why is my bill the same?". The merchant FAQ scores highest but isn't passed to the agent. |
