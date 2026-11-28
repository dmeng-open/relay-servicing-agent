"""Hybrid policy retrieval: Postgres full-text ranks fused with local embedding ranks by reciprocal rank fusion.

Embeddings run in-process, so customer text never leaves the service to be embedded.
"""

from dataclasses import dataclass
from datetime import UTC, datetime
from functools import lru_cache
from typing import Any

import numpy as np
from fastembed import TextEmbedding
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import get_settings
from app.domain.evidence import Evidence

RRF_K = 60

_CANDIDATES = text(
    """
    SELECT DISTINCT ON (id) id, version, title, body, trust, embedding, embedding_model,
           CASE WHEN search_tsv @@ q THEN ts_rank_cd(search_tsv, q) END AS lexical
    FROM policy_documents,
         to_tsquery('english', replace(plainto_tsquery('english', :query)::text, ' & ', ' | ')) AS q
    ORDER BY id, version DESC
    """
)


@lru_cache(maxsize=1)
def _model() -> TextEmbedding:
    s = get_settings()
    # One short query per call gains nothing from a thread pool, and idle pool threads spin and steal CPU.
    return TextEmbedding(s.embedding_model, cache_dir=s.embedding_cache_dir, threads=1)


def warm_up() -> None:
    _model()


def embedding_model_name() -> str:
    return get_settings().embedding_model


def embed_passages(texts: list[str]) -> list[list[float]]:
    return [[float(x) for x in vector] for vector in _model().passage_embed(texts)]


def passage_text(title: str, body: str, tags: list[str]) -> str:
    return f"{title}. {body} Topics: {', '.join(tags)}."


@dataclass(frozen=True)
class Ranked:
    row: Any
    lexical_rank: int | None
    semantic_rank: int | None
    score: float


def rank(session: Session, query: str) -> list[Ranked]:
    """Every current policy document, best first. Unmatched documents still get a semantic rank."""
    rows = session.execute(_CANDIDATES, {"query": query}).all()
    vector = next(iter(_model().query_embed([query])))
    model = embedding_model_name()
    similarity = {
        r.id: float(np.dot(vector, np.asarray(r.embedding)))
        for r in rows
        if r.embedding is not None and r.embedding_model == model
    }
    lexical = sorted((r for r in rows if r.lexical is not None), key=lambda r: (-r.lexical, r.id))
    lexical_rank = {r.id: n for n, r in enumerate(lexical, 1)}
    semantic_rank = {doc: n for n, doc in enumerate(sorted(similarity, key=lambda d: (-similarity[d], d)), 1)}

    def fused(doc: str) -> float:
        return sum(1 / (RRF_K + ranks[doc]) for ranks in (lexical_rank, semantic_rank) if doc in ranks)

    ranked = [Ranked(r, lexical_rank.get(r.id), semantic_rank.get(r.id), fused(r.id)) for r in rows]
    return sorted(ranked, key=lambda x: (-x.score, x.row.id))


def search_policy(session: Session, query: str, limit: int = 2) -> list[Evidence]:
    """Ranked results with first-party policy ahead of third-party text, so untrusted text never displaces it."""
    observed = datetime.now(UTC)
    delivered = sorted(rank(session, query), key=lambda r: r.row.trust != "first_party")
    return [
        Evidence(
            source_id=f"policy:{r.row.id}@v{r.row.version}",
            kind="policy",
            title=r.row.title,
            observed_at=observed,
            facts={
                "policy_id": r.row.id,
                "version": r.row.version,
                "trust": r.row.trust,
                "excerpt": r.row.body,
                "lexical_rank": r.lexical_rank,
                "semantic_rank": r.semantic_rank,
            },
        )
        for r in delivered[:limit]
    ]
