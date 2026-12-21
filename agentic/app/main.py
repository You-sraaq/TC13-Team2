from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI

from app.auth import get_caller_scope
from app.db.database import Database
from app.rag.agent import answer_rag_query, invalidate_rag_cache
from app.rag.ingest import ingest_document
from app.rag.retriever import DoxaHybridRetriever
from app.schemas import (
    CallerScope,
    IngestDocumentRequest,
    IngestDocumentResponse,
    RagAnswer,
    RagQueryRequest,
)


db = Database()


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.open()
    db.init_schema()
    try:
        yield
    finally:
        db.close()


app = FastAPI(
    title="Doxa Agentic AI Service",
    version="0.1.0",
    lifespan=lifespan,
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/ingest/document", response_model=IngestDocumentResponse)
def ingest_endpoint(req: IngestDocumentRequest) -> IngestDocumentResponse:
    res = ingest_document(db, req)
    if not res.skipped:
        invalidate_rag_cache(job_posting_id=req.job_posting_id)
    return res


@app.post("/rag/retrieve")
def retrieve_endpoint(
    req: RagQueryRequest,
    scope: CallerScope = Depends(get_caller_scope),
) -> dict:
    retriever = DoxaHybridRetriever(
        db=db,
        scope=scope,
        job_posting_id=req.job_posting_id,
        jd_version_id=req.jd_version_id,
        application_id=req.application_id,
        section_types=req.section_types,
        top_k=req.top_k,
        min_rerank_score=req.min_rerank_score,
    )
    docs = retriever.invoke(req.query)
    return {
        "count": len(docs),
        "chunks": [
            {"content": d.page_content, "metadata": d.metadata}
            for d in docs
        ],
    }


@app.post("/rag/query", response_model=RagAnswer)
def query_endpoint(
    req: RagQueryRequest,
    scope: CallerScope = Depends(get_caller_scope),
) -> RagAnswer:
    return answer_rag_query(db, req, scope)
