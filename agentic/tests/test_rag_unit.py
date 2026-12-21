from __future__ import annotations

import sys
from pathlib import Path

from langchain_core.documents import Document

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.rag.agent import verify_citations
from app.rag.chunker import chunk_pages
from app.rag.parser import ParsedPage, normalize_extracted_text
from app.schemas import Citation, RagAnswer


def test_normalize_french_accent_artifacts() -> None:
    raw = "D \u0301eveloppeuse Full-Stack — \u0301Etudiante en 4`eme ann\u0301ee F\u0301ev. 2020"
    norm = normalize_extracted_text(raw)
    assert "Développeuse" in norm
    assert "Étudiante" in norm
    assert "4ème" in norm
    assert "Fév. 2020" in norm


def test_section_aware_chunking_bilingual() -> None:
    text = (
        "Profil\nData Analyst junior.\n"
        "Expériences professionnelles\nData Analyst chez Banque Nationale (2022-2024).\n"
        "Projets\nPipeline ETL Python + PostgreSQL.\n"
        "Certifications\nAtelier Power BI 2 jours.\n"
        "Formation\nMaster Data Science.\n"
        "Compétences\nPython, SQL, Power BI."
    )
    chunks = chunk_pages(document_id="doc-1", pages=[ParsedPage(page_number=1, text=text)])
    sections = [c.section_type for c in chunks]
    assert "summary" in sections
    assert "work_experience" in sections
    assert "project" in sections
    assert "certification_or_course" in sections
    assert "education" in sections
    assert "skills_list" in sections


def test_verify_citations_drops_unverified_quotes() -> None:
    docs = [
        Document(
            page_content="Développement d'un outil de gestion pour Banque Nationale de l'Habitat.",
            metadata={
                "chunk_id": "doc-1::p1::c0",
                "document_id": "doc-1",
                "application_id": "app-1",
                "candidate_name": "Malik",
                "section_type": "project",
                "page_number": 1,
            },
        )
    ]
    raw = RagAnswer(
        answer="Candidate built a tool for Banque Nationale de l'Habitat.",
        match_tier="strong_direct",
        reasoning="Direct project experience.",
        citations=[
            Citation(
                chunk_id="doc-1::p1::c0",
                document_id="doc-1",
                section_type="project",
                page_number=1,
                exact_quote="Banque Nationale de l'Habitat",
            ),
            Citation(
                chunk_id="doc-1::p1::c0",
                document_id="doc-1",
                section_type="project",
                page_number=1,
                exact_quote="10 years at Goldman Sachs",
            ),
        ],
    )
    verified = verify_citations(raw, docs)
    assert len(verified.citations) == 1
    assert verified.citations[0].exact_quote == "Banque Nationale de l'Habitat"
    assert verified.unverified_quotes_dropped == 1


if __name__ == "__main__":
    test_normalize_french_accent_artifacts()
    test_section_aware_chunking_bilingual()
    test_verify_citations_drops_unverified_quotes()
    print("All RAG unit tests passed.")
