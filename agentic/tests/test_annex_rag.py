"""Annex-derived integration tests for the Hybrid RAG pipeline.

Covers the three RAG-critical pain points from Training Camp XIII - Annex (EN):
1. Ines (Internal Recruiter): Banking + Power BI experience in work_experience/project
   vs. a 2-day Power BI training course (certification_or_course).
2. Mehdi (Operational Assessor): Assignment-scoped RBAC & archived drive isolation.
3. Samira (HR Director): Pinned jd_version_id snapshot isolation (jd-v1 vs jd-v2).
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db.database import Database
from app.rag.embeddings import embed_texts
from app.rag.retriever import DoxaHybridRetriever
from app.schemas import CallerScope


def _seed_annex_fixtures(db: Database) -> None:
    fixtures = [
        {
            "document_id": "annex-doc-banking-real",
            "doc_type": "cv",
            "job_posting_id": "job-annex-da",
            "jd_version_id": "jd-v1",
            "application_id": "app-annex-real",
            "candidate_name": "Karim Mansouri",
            "source_uri": "fixture://karim",
            "content_hash": "hash-real",
            "is_archived": False,
            "chunks": [
                {
                    "chunk_id": "annex-real::p1::c0",
                    "section_type": "work_experience",
                    "page_number": 1,
                    "chunk_index": 0,
                    "content": (
                        "Data Analyst chez BNP Paribas Algérie (2022-2024): "
                        "Conception de tableaux de bord Power BI pour le suivi du risque crédit "
                        "dans le secteur bancaire et automatisation des reportings."
                    ),
                }
            ],
        },
        {
            "document_id": "annex-doc-workshop-only",
            "doc_type": "cv",
            "job_posting_id": "job-annex-da",
            "jd_version_id": "jd-v1",
            "application_id": "app-annex-workshop",
            "candidate_name": "Lina Haddad",
            "source_uri": "fixture://lina",
            "content_hash": "hash-workshop",
            "is_archived": False,
            "chunks": [
                {
                    "chunk_id": "annex-workshop::p1::c0",
                    "section_type": "certification_or_course",
                    "page_number": 1,
                    "chunk_index": 0,
                    "content": (
                        "Formation courte Power BI (2 jours, 2024): initiation aux graphiques "
                        "et étude de cas fictive sur le secteur bancaire."
                    ),
                }
            ],
        },
        {
            "document_id": "annex-doc-archived-last-year",
            "doc_type": "cv",
            "job_posting_id": "job-annex-old",
            "jd_version_id": "jd-v1",
            "application_id": "app-annex-old",
            "candidate_name": "Yacine Archived",
            "source_uri": "fixture://yacine",
            "content_hash": "hash-archived",
            "is_archived": True,
            "chunks": [
                {
                    "chunk_id": "annex-old::p1::c0",
                    "section_type": "work_experience",
                    "page_number": 1,
                    "chunk_index": 0,
                    "content": "Senior Data Analyst Power BI secteur bancaire (campagne 2025 archivée).",
                }
            ],
        },
        {
            "document_id": "annex-doc-jd-v2",
            "doc_type": "jd",
            "job_posting_id": "job-annex-da",
            "jd_version_id": "jd-v2",
            "application_id": None,
            "candidate_name": None,
            "source_uri": "fixture://jd-v2",
            "content_hash": "hash-jd-v2",
            "is_archived": False,
            "chunks": [
                {
                    "chunk_id": "annex-jd-v2::p1::c0",
                    "section_type": "other",
                    "page_number": 1,
                    "chunk_index": 0,
                    "content": "JD v2: Power BI et secteur bancaire requis avec Snowflake.",
                }
            ],
        },
    ]

    for doc in fixtures:
        texts = [c["content"] for c in doc["chunks"]]
        vectors = embed_texts(texts)
        for chunk, vec in zip(doc["chunks"], vectors, strict=True):
            chunk["embedding"] = vec
        db.upsert_document_with_chunks(**doc)


def run_annex_tests() -> None:
    db = Database()
    db.open()
    db.init_schema()
    try:
        _seed_annex_fixtures(db)

        # Test 1 (Ines): Section-aware filtering separates real banking/Power BI experience from 2-day workshop
        recruiter_scope = CallerScope(
            user_id="ines-recruiter",
            role="internal_recruiter",
            allowed_job_posting_ids=["job-annex-da"],
        )
        r_exp = DoxaHybridRetriever(
            db=db,
            scope=recruiter_scope,
            job_posting_id="job-annex-da",
            section_types=["work_experience", "project"],
            top_k=5,
        ).invoke("banking sector Power BI")
        exp_doc_ids = [d.metadata["document_id"] for d in r_exp]
        assert "annex-doc-banking-real" in exp_doc_ids, f"Expected real banking CV, got {exp_doc_ids}"
        assert "annex-doc-workshop-only" not in exp_doc_ids, f"Workshop CV leaked into experience filter: {exp_doc_ids}"
        print("[PASS] Test 1 (Ines - Section-aware RAG): real banking+Power BI found; 2-day workshop excluded.")

        # Test 2 (Mehdi): Assignment-scoped RBAC & archived drive isolation
        assessor_scope = CallerScope(
            user_id="mehdi-assessor",
            role="operational_assessor",
            allowed_application_ids=["app-annex-workshop"],
        )
        r_mehdi = DoxaHybridRetriever(
            db=db,
            scope=assessor_scope,
            top_k=5,
        ).invoke("Power BI secteur bancaire")
        mehdi_doc_ids = [d.metadata["document_id"] for d in r_mehdi]
        assert "annex-doc-archived-last-year" not in mehdi_doc_ids, "Archived CV leaked!"
        assert "annex-doc-banking-real" not in mehdi_doc_ids, "Unassigned CV leaked to assessor!"
        assert all(d.metadata["application_id"] == "app-annex-workshop" for d in r_mehdi)
        print("[PASS] Test 2 (Mehdi - RBAC & Archive isolation): only assigned active application visible.")

        # Test 3 (Samira): Pinned jd_version_id prevents mid-process JD drift
        samira_scope = CallerScope(
            user_id="samira-hr",
            role="hr_director",
            allowed_job_posting_ids=["job-annex-da"],
            pinned_jd_version_id="jd-v1",
        )
        r_samira = DoxaHybridRetriever(
            db=db,
            scope=samira_scope,
            top_k=5,
        ).invoke("Snowflake Power BI secteur bancaire")
        samira_versions = {d.metadata["jd_version_id"] for d in r_samira}
        assert "jd-v2" not in samira_versions, f"JD v2 leaked into pinned jd-v1 scope: {samira_versions}"
        print("[PASS] Test 3 (Samira - Pinned jd_version_id): jd-v2 excluded when pinned to jd-v1.")
    finally:
        db.close()


if __name__ == "__main__":
    run_annex_tests()
