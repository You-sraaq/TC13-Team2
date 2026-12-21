from __future__ import annotations

from functools import lru_cache
from fastembed import TextEmbedding

from app.config import get_settings


@lru_cache(maxsize=1)
def get_embedding_model() -> TextEmbedding:
    settings = get_settings()
    return TextEmbedding(model_name=settings.fastembed_model)


def embed_texts(texts: list[str]) -> list[list[float]]:
    if not texts:
        return []
    model = get_embedding_model()
    return [vec.tolist() for vec in model.embed(texts)]


def embed_query(query: str) -> list[float]:
    model = get_embedding_model()
    vectors = list(model.embed([query]))
    return vectors[0].tolist()
