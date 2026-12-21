from __future__ import annotations

from langchain_core.callbacks import CallbackManagerForRetrieverRun
from langchain_core.documents import Document
from langchain_core.retrievers import BaseRetriever
from pydantic import ConfigDict

from app.db.database import Database
from app.rag.embeddings import embed_query
from app.rag.reranker import rerank_chunks
from app.schemas import CallerScope, SectionType


class DoxaHybridRetriever(BaseRetriever):
    """LangChain BaseRetriever backed by RBAC-prefiltered pgvector + tsvector + RRF + FlashRank."""

    model_config = ConfigDict(arbitrary_types_allowed=True)

    db: Database
    scope: CallerScope
    job_posting_id: str | None = None
    jd_version_id: str | None = None
    application_id: str | None = None
    section_types: list[SectionType] | None = None
    top_k: int = 8
    min_rerank_score: float = 0.0005

    def _get_relevant_documents(
        self,
        query: str,
        *,
        run_manager: CallbackManagerForRetrieverRun,
    ) -> list[Document]:
        query_vec = embed_query(query)
        rrf_candidates = self.db.hybrid_search(
            query_text=query,
            query_embedding=query_vec,
            scope=self.scope,
            job_posting_id=self.job_posting_id,
            jd_version_id=self.jd_version_id,
            application_id=self.application_id,
            section_types=self.section_types,
            dense_limit=40,
            sparse_limit=40,
            rrf_k=60,
            final_limit=30,
        )
        reranked = rerank_chunks(
            query,
            rrf_candidates,
            top_k=self.top_k,
            min_score=self.min_rerank_score,
        )

        docs: list[Document] = []
        for row in reranked:
            docs.append(
                Document(
                    page_content=row["content"],
                    metadata={
                        "chunk_id": row["chunk_id"],
                        "document_id": row["document_id"],
                        "doc_type": row["doc_type"],
                        "job_posting_id": row["job_posting_id"],
                        "jd_version_id": row["jd_version_id"],
                        "application_id": row["application_id"],
                        "candidate_name": row["candidate_name"],
                        "section_type": row["section_type"],
                        "page_number": row["page_number"],
                        "rrf_score": float(row["rrf_score"]),
                        "rerank_score": float(row["rerank_score"]),
                    },
                )
            )
        return docs
