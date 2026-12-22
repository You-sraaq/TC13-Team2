from __future__ import annotations

from pathlib import Path

from app.db.database import Database
from app.rag.chunker import chunk_pages
from app.rag.embeddings import embed_texts
from app.rag.parser import compute_file_hash, parse_document
from app.schemas import IngestDocumentRequest, IngestDocumentResponse


def ingest_document(
    db: Database,
    req: IngestDocumentRequest,
    *,
    force: bool = False,
) -> IngestDocumentResponse:
    """Parse, section-chunk, embed, and index a document into Postgres + pgvector."""
    path = Path(req.file_path)
    file_hash = compute_file_hash(path)

    if not force:
        existing_hash = db.get_document_hash(req.document_id)
        if existing_hash == file_hash:
            return IngestDocumentResponse(
                document_id=req.document_id,
                chunks_indexed=0,
                parser_used="cached",
                skipped=True,
            )

    parsed = parse_document(path)
    chunks = chunk_pages(document_id=req.document_id, pages=parsed.pages)
    candidate_name = req.candidate_name or _infer_candidate_name(
        parsed.pages[0].text if parsed.pages else ""
    )

    enriched_texts = [
        _with_context_header(
            content=c.content,
            candidate_name=candidate_name,
            section_type=c.section_type,
            page_number=c.page_number,
        )
        for c in chunks
    ]
    vectors = embed_texts(enriched_texts)
    chunk_rows = [
        {
            "chunk_id": chunk.chunk_id,
            "section_type": chunk.section_type,
            "page_number": chunk.page_number,
            "chunk_index": chunk.chunk_index,
            "content": enriched_text,
            "embedding": vector,
            "metadata": {"parser_used": parsed.parser_used},
        }
        for chunk, enriched_text, vector in zip(chunks, enriched_texts, vectors, strict=True)
    ]

    db.upsert_document_with_chunks(
        document_id=req.document_id,
        doc_type=req.doc_type,
        job_posting_id=req.job_posting_id,
        jd_version_id=req.jd_version_id,
        application_id=req.application_id,
        candidate_name=candidate_name,
        source_uri=str(path),
        content_hash=parsed.content_hash,
        is_archived=req.is_archived,
        chunks=chunk_rows,
    )

    return IngestDocumentResponse(
        document_id=req.document_id,
        chunks_indexed=len(chunk_rows),
        parser_used=parsed.parser_used,
        skipped=False,
    )


def _with_context_header(
    *,
    content: str,
    candidate_name: str | None,
    section_type: str,
    page_number: int,
) -> str:
    label = candidate_name or "Unknown"
    return f"[Candidate: {label} | Section: {section_type} | Page: {page_number}]\n{content}"


def _infer_candidate_name(first_page_text: str) -> str | None:
    for line in first_page_text.splitlines():
        cleaned = line.strip(" #*_")
        if cleaned and len(cleaned) <= 60:
            return cleaned
    return None
