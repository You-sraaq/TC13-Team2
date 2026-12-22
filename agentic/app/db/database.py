from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from pgvector.psycopg import register_vector
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from app.config import get_settings
from app.schemas import CallerScope, SectionType


_SCHEMA_PATH = Path(__file__).with_name("schema.sql")


class Database:
    """PostgreSQL + pgvector connection pool and hybrid retrieval queries."""

    def __init__(self, dsn: str | None = None) -> None:
        self._dsn = dsn or get_settings().database_url
        self._pool: ConnectionPool | None = None

    def open(self) -> None:
        if self._pool is None:
            import psycopg

            with psycopg.connect(self._dsn) as conn:
                conn.execute("CREATE EXTENSION IF NOT EXISTS vector")
                conn.commit()

            self._pool = ConnectionPool(
                conninfo=self._dsn,
                min_size=1,
                max_size=10,
                configure=register_vector,
                kwargs={"row_factory": dict_row},
            )
            self._pool.wait()

    def close(self) -> None:
        if self._pool is not None:
            self._pool.close()
            self._pool = None

    @property
    def pool(self) -> ConnectionPool:
        if self._pool is None:
            self.open()
        assert self._pool is not None
        return self._pool

    def init_schema(self) -> None:
        sql = _SCHEMA_PATH.read_text(encoding="utf-8")
        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(sql)
            conn.commit()

    def get_document_hash(self, document_id: str) -> str | None:
        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT content_hash FROM rag_documents WHERE document_id = %s",
                    (document_id,),
                )
                row = cur.fetchone()
                return row["content_hash"] if row else None

    def upsert_document_with_chunks(
        self,
        *,
        document_id: str,
        doc_type: str,
        job_posting_id: str,
        jd_version_id: str,
        application_id: str | None,
        candidate_name: str | None,
        source_uri: str,
        content_hash: str,
        is_archived: bool,
        chunks: list[dict[str, Any]],
    ) -> None:
        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO rag_documents (
                        document_id, doc_type, job_posting_id, jd_version_id,
                        application_id, candidate_name, source_uri, content_hash, is_archived
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (document_id) DO UPDATE SET
                        doc_type = EXCLUDED.doc_type,
                        job_posting_id = EXCLUDED.job_posting_id,
                        jd_version_id = EXCLUDED.jd_version_id,
                        application_id = EXCLUDED.application_id,
                        candidate_name = EXCLUDED.candidate_name,
                        source_uri = EXCLUDED.source_uri,
                        content_hash = EXCLUDED.content_hash,
                        is_archived = EXCLUDED.is_archived,
                        updated_at = NOW()
                    """,
                    (
                        document_id,
                        doc_type,
                        job_posting_id,
                        jd_version_id,
                        application_id,
                        candidate_name,
                        source_uri,
                        content_hash,
                        is_archived,
                    ),
                )
                cur.execute("DELETE FROM rag_chunks WHERE document_id = %s", (document_id,))
                if chunks:
                    cur.executemany(
                        """
                        INSERT INTO rag_chunks (
                            chunk_id, document_id, doc_type, job_posting_id, jd_version_id,
                            application_id, candidate_name, section_type, page_number,
                            chunk_index, content, embedding, is_archived, metadata
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb)
                        """,
                        [
                            (
                                c["chunk_id"],
                                document_id,
                                doc_type,
                                job_posting_id,
                                jd_version_id,
                                application_id,
                                candidate_name,
                                c["section_type"],
                                c["page_number"],
                                c["chunk_index"],
                                c["content"],
                                c["embedding"],
                                is_archived,
                                json.dumps(c.get("metadata", {})),
                            )
                            for c in chunks
                        ],
                    )
            conn.commit()

    def hybrid_search(
        self,
        *,
        query_text: str,
        query_embedding: list[float],
        scope: CallerScope,
        job_posting_id: str | None = None,
        jd_version_id: str | None = None,
        application_id: str | None = None,
        section_types: list[SectionType] | None = None,
        dense_limit: int = 40,
        sparse_limit: int = 40,
        rrf_k: int = 60,
        final_limit: int = 30,
    ) -> list[dict[str, Any]]:
        """Run RBAC-prefiltered dense + sparse retrieval merged via RRF."""
        where_clauses = ["is_archived = FALSE"]
        params: list[Any] = []

        if scope.allowed_doc_types:
            where_clauses.append("doc_type = ANY(%s)")
            params.append(scope.allowed_doc_types)

        if scope.allowed_job_posting_ids is not None:
            where_clauses.append("job_posting_id = ANY(%s)")
            params.append(scope.allowed_job_posting_ids)

        if scope.allowed_application_ids is not None:
            where_clauses.append("application_id = ANY(%s)")
            params.append(scope.allowed_application_ids)

        effective_jd_version = jd_version_id or scope.pinned_jd_version_id
        if effective_jd_version:
            where_clauses.append("jd_version_id = %s")
            params.append(effective_jd_version)

        if job_posting_id:
            where_clauses.append("job_posting_id = %s")
            params.append(job_posting_id)

        if application_id:
            where_clauses.append("application_id = %s")
            params.append(application_id)

        if section_types:
            where_clauses.append("section_type = ANY(%s)")
            params.append(list(section_types))

        where_sql = " AND ".join(where_clauses)
        ts_query_str = _build_or_tsquery(query_text)

        sql = f"""
        WITH scoped AS (
            SELECT chunk_id, document_id, doc_type, job_posting_id, jd_version_id,
                   application_id, candidate_name, section_type, page_number,
                   chunk_index, content, tsv, embedding, metadata
            FROM rag_chunks
            WHERE {where_sql}
        ),
        dense AS (
            SELECT chunk_id,
                   ROW_NUMBER() OVER (ORDER BY embedding <=> %s::vector) AS dense_rank,
                   1.0 - (embedding <=> %s::vector) AS dense_score
            FROM scoped
            ORDER BY embedding <=> %s::vector
            LIMIT %s
        ),
        sparse AS (
            SELECT chunk_id,
                   ROW_NUMBER() OVER (ORDER BY ts_rank_cd(tsv, to_tsquery('simple', %s)) DESC) AS sparse_rank,
                   ts_rank_cd(tsv, to_tsquery('simple', %s)) AS sparse_score
            FROM scoped
            WHERE %s <> '' AND tsv @@ to_tsquery('simple', %s)
            ORDER BY sparse_score DESC
            LIMIT %s
        ),
        rrf AS (
            SELECT COALESCE(d.chunk_id, s.chunk_id) AS chunk_id,
                   COALESCE(1.0 / (%s + d.dense_rank), 0.0) +
                   COALESCE(1.0 / (%s + s.sparse_rank), 0.0) AS rrf_score,
                   d.dense_score,
                   s.sparse_score
            FROM dense d
            FULL OUTER JOIN sparse s ON d.chunk_id = s.chunk_id
        )
        SELECT sc.chunk_id, sc.document_id, sc.doc_type, sc.job_posting_id,
               sc.jd_version_id, sc.application_id, sc.candidate_name,
               sc.section_type, sc.page_number, sc.chunk_index, sc.content,
               sc.metadata, r.rrf_score, r.dense_score, r.sparse_score
        FROM rrf r
        JOIN scoped sc ON sc.chunk_id = r.chunk_id
        ORDER BY r.rrf_score DESC
        LIMIT %s
        """

        query_params = [
            *params,
            query_embedding,
            query_embedding,
            query_embedding,
            dense_limit,
            ts_query_str,
            ts_query_str,
            ts_query_str,
            ts_query_str,
            sparse_limit,
            rrf_k,
            rrf_k,
            final_limit,
        ]

        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(sql, query_params)
                return list(cur.fetchall())

    def _build_scoped_predicates(
        self,
        scope: CallerScope,
        *,
        job_posting_id: str,
        jd_version_id: str | None = None,
        allowed_doc_types: list[str] | None = None,
    ) -> tuple[list[str], list[Any]]:
        """Build fail-closed RBAC SQL predicates shared by direct B-Tree queries."""
        where_clauses = ["is_archived = FALSE", "job_posting_id = %s"]
        params: list[Any] = [job_posting_id]

        effective_doc_types = (
            [d for d in allowed_doc_types if d in scope.allowed_doc_types]
            if allowed_doc_types is not None
            else list(scope.allowed_doc_types)
        )
        if effective_doc_types:
            where_clauses.append("doc_type = ANY(%s)")
            params.append(effective_doc_types)
        else:
            where_clauses.append("FALSE")

        if scope.allowed_job_posting_ids is not None:
            where_clauses.append("job_posting_id = ANY(%s)")
            params.append(scope.allowed_job_posting_ids)

        if scope.allowed_application_ids is not None:
            where_clauses.append("application_id = ANY(%s)")
            params.append(scope.allowed_application_ids)

        if scope.pinned_jd_version_id:
            where_clauses.append("jd_version_id = %s")
            params.append(scope.pinned_jd_version_id)

        if jd_version_id:
            where_clauses.append("jd_version_id = %s")
            params.append(jd_version_id)

        return where_clauses, params

    def list_scoped_applications(
        self,
        scope: CallerScope,
        *,
        job_posting_id: str,
        jd_version_id: str | None = None,
        application_ids: list[str] | None = None,
    ) -> list[dict[str, Any]]:
        """List distinct non-archived CV applications scoped to the caller (B-Tree lookup)."""
        where_clauses, params = self._build_scoped_predicates(
            scope,
            job_posting_id=job_posting_id,
            jd_version_id=jd_version_id,
            allowed_doc_types=["cv"],
        )
        where_clauses.append("application_id IS NOT NULL")

        if application_ids is not None:
            if not application_ids:
                return []
            where_clauses.append("application_id = ANY(%s)")
            params.append(list(application_ids))

        where_sql = " AND ".join(where_clauses)
        sql = f"""
        SELECT application_id,
               MAX(candidate_name) AS candidate_name,
               MAX(jd_version_id) AS jd_version_id,
               STRING_AGG(content_hash, '|' ORDER BY document_id) AS content_hash
        FROM rag_documents
        WHERE {where_sql}
        GROUP BY application_id
        ORDER BY application_id ASC
        """
        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(sql, params)
                return list(cur.fetchall())

    def get_chunks_for_application(
        self,
        scope: CallerScope,
        *,
        application_id: str,
        job_posting_id: str,
        jd_version_id: str | None = None,
        section_types: list[SectionType] | None = None,
        query_embedding: list[float] | None = None,
    ) -> list[dict[str, Any]]:
        """Fetch all non-archived CV chunks for one application via B-Tree idx_rag_chunks_prefilter.

        Bypasses global HNSW vector scan so 400+ candidate CVs never suffer neighbor starvation.
        """
        where_clauses, params = self._build_scoped_predicates(
            scope,
            job_posting_id=job_posting_id,
            jd_version_id=jd_version_id,
            allowed_doc_types=["cv"],
        )
        where_clauses.append("application_id = %s")
        params.append(application_id)

        if section_types:
            where_clauses.append("section_type = ANY(%s)")
            params.append(list(section_types))

        where_sql = " AND ".join(where_clauses)
        cosine_select = (
            ", COALESCE(1.0 - (embedding <=> %s::vector), 0.0) AS cosine_score"
            if query_embedding is not None
            else ""
        )
        sql = f"""
        SELECT chunk_id, document_id, doc_type, job_posting_id, jd_version_id,
               application_id, candidate_name, section_type, page_number,
               chunk_index, content, metadata{cosine_select}
        FROM rag_chunks
        WHERE {where_sql}
        ORDER BY page_number ASC, chunk_index ASC
        """
        exec_params = ([query_embedding, *params] if query_embedding is not None else params)
        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(sql, exec_params)
                return list(cur.fetchall())


def _build_or_tsquery(query_text: str) -> str:
    """Convert natural language query into a safe OR-joined simple tsquery."""
    tokens = re.findall(r"[A-Za-zÀ-ÖØ-öø-ÿ0-9_+#.-]{2,}", query_text.lower())
    clean_tokens = []
    seen: set[str] = set()
    for tok in tokens:
        sanitized = re.sub(r"[^a-zà-öø-ÿ0-9_]", "", tok)
        if len(sanitized) >= 2 and sanitized not in seen:
            seen.add(sanitized)
            clean_tokens.append(sanitized)
    return " | ".join(clean_tokens)
