from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any

from flashrank import Ranker, RerankRequest

from app.config import get_settings


_DEFAULT_CACHE_DIR = Path(__file__).resolve().parents[2] / ".cache" / "flashrank"


@lru_cache(maxsize=1)
def get_reranker() -> Ranker:
    settings = get_settings()
    _DEFAULT_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    return Ranker(model_name=settings.flashrank_model, cache_dir=str(_DEFAULT_CACHE_DIR))


def rerank_chunks(
    query: str,
    chunks: list[dict[str, Any]],
    *,
    top_k: int = 8,
    min_score: float = 0.0,
) -> list[dict[str, Any]]:
    """Score (query, chunk) pairs jointly with FlashRank, filter by min_score, and return top_k."""
    if not chunks:
        return []

    ranker = get_reranker()
    passages = [
        {"id": idx, "text": chunk["content"], "meta": chunk}
        for idx, chunk in enumerate(chunks)
    ]
    results = ranker.rerank(RerankRequest(query=query, passages=passages))

    reranked: list[dict[str, Any]] = []
    for item in results:
        score = float(item["score"])
        if score < min_score:
            continue
        chunk = dict(item["meta"])
        chunk["rerank_score"] = score
        reranked.append(chunk)
        if len(reranked) >= top_k:
            break
    return reranked
