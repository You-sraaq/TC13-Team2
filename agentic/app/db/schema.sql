CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS rag_documents (
    document_id TEXT PRIMARY KEY,
    doc_type TEXT NOT NULL,
    job_posting_id TEXT NOT NULL,
    jd_version_id TEXT NOT NULL,
    application_id TEXT,
    candidate_name TEXT,
    source_uri TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rag_chunks (
    chunk_id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES rag_documents(document_id) ON DELETE CASCADE,
    doc_type TEXT NOT NULL,
    job_posting_id TEXT NOT NULL,
    jd_version_id TEXT NOT NULL,
    application_id TEXT,
    candidate_name TEXT,
    section_type TEXT NOT NULL,
    page_number INTEGER NOT NULL,
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    tsv tsvector GENERATED ALWAYS AS (to_tsvector('simple', coalesce(content, ''))) STORED,
    embedding vector(384) NOT NULL,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_rag_chunks_prefilter
    ON rag_chunks (job_posting_id, jd_version_id, application_id, section_type)
    WHERE is_archived = FALSE;

CREATE INDEX IF NOT EXISTS idx_rag_chunks_embedding_hnsw
    ON rag_chunks USING hnsw (embedding vector_cosine_ops);

CREATE INDEX IF NOT EXISTS idx_rag_chunks_tsv_gin
    ON rag_chunks USING gin (tsv);
