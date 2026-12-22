from __future__ import annotations

import sys
from pathlib import Path

from langchain_core.documents import Document

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.rag.agent import (
    _RAG_CACHE,
    _make_cache_key,
    edges_first,
    fit_context_budget,
    invalidate_rag_cache,
    invoke_with_retry,
    verify_citations,
)
from app.rag.chunker import chunk_pages
from app.rag.ingest import _with_context_header
from app.rag.parser import ParsedPage, normalize_extracted_text
from app.schemas import CallerScope, Citation, RagAnswer, RagQueryRequest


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


def test_context_budget_and_edges_first() -> None:
    docs = [
        Document(page_content="A" * 400, metadata={"chunk_id": f"c{i}"})
        for i in range(5)
    ]
    kept = fit_context_budget(docs, max_tokens=250)
    assert [d.metadata["chunk_id"] for d in kept] == ["c0", "c1"]

    ordered = edges_first([Document(page_content="x", metadata={"chunk_id": f"c{i}"}) for i in range(4)])
    assert [d.metadata["chunk_id"] for d in ordered] == ["c0", "c2", "c3", "c1"]


def test_invoke_with_retry_handles_transient_then_stops_on_permanent() -> None:
    class Flaky:
        def __init__(self) -> None:
            self.calls = 0

        def invoke(self, _messages):
            self.calls += 1
            if self.calls < 2:
                raise TimeoutError("transient timeout")
            return "ok"

    assert invoke_with_retry(Flaky(), [], attempts=3, base_delay=0.0, cap_delay=0.0) == "ok"

    class AuthError(Exception):
        status_code = 401

    class PermanentFail:
        def __init__(self) -> None:
            self.calls = 0

        def invoke(self, _messages):
            self.calls += 1
            raise AuthError("unauthorized")

    pf = PermanentFail()
    try:
        invoke_with_retry(pf, [], attempts=3, base_delay=0.0, cap_delay=0.0)
        assert False, "Expected AuthError"
    except AuthError:
        assert pf.calls == 1


def test_contextual_chunk_header() -> None:
    enriched = _with_context_header(
        content="Built ETL pipeline.",
        candidate_name="Malik Boudjemaa",
        section_type="project",
        page_number=2,
    )
    assert enriched.startswith("[Candidate: Malik Boudjemaa | Section: project | Page: 2]\n")
    assert enriched.endswith("Built ETL pipeline.")


def test_rag_cache_key_and_invalidation() -> None:
    import time

    _RAG_CACHE.clear()
    req1 = RagQueryRequest(query="Power BI", job_posting_id="job-1")
    req2 = RagQueryRequest(query="Power BI", job_posting_id="job-2")
    s1 = CallerScope(user_id="u1", role="internal_recruiter")
    s2 = CallerScope(user_id="u2", role="operational_assessor", allowed_application_ids=["app-1"])

    k1 = _make_cache_key(req1, s1, "primary")
    k2 = _make_cache_key(req1, s2, "primary")
    k3 = _make_cache_key(req2, s1, "primary")
    assert k1 != k2 and k1 != k3

    dummy = RagAnswer(answer="ok", match_tier="strong_direct", reasoning="r")
    _RAG_CACHE[k1] = (time.monotonic(), "job-1", dummy)
    _RAG_CACHE[k3] = (time.monotonic(), "job-2", dummy)
    removed = invalidate_rag_cache(job_posting_id="job-1")
    assert removed == 1
    assert k1 not in _RAG_CACHE and k3 in _RAG_CACHE
    _RAG_CACHE.clear()


def test_telemetry_and_cache_flow() -> None:
    from unittest.mock import patch
    from langchain_core.messages import AIMessage
    from app.db.database import Database
    from app.rag.agent import answer_rag_query

    _RAG_CACHE.clear()
    fake_doc = Document(
        page_content="Built Python and FastAPI backend.",
        metadata={
            "chunk_id": "doc-1::p1::c0",
            "document_id": "doc-1",
            "application_id": "app-1",
            "candidate_name": "Malik",
            "section_type": "project",
            "page_number": 1,
        },
    )
    parsed = RagAnswer(
        answer="Malik built a Python and FastAPI backend.",
        match_tier="strong_direct",
        reasoning="Direct project evidence.",
        citations=[
            Citation(
                chunk_id="doc-1::p1::c0",
                document_id="doc-1",
                section_type="project",
                page_number=1,
                exact_quote="Python and FastAPI backend",
            )
        ],
    )
    raw = AIMessage(
        content="{}",
        usage_metadata={"input_tokens": 120, "output_tokens": 45, "total_tokens": 165},
    )

    class FakeStructuredLLM:
        def invoke(self, _messages):
            return {"raw": raw, "parsed": parsed, "parsing_error": None}

    class FakeChatModel:
        def with_structured_output(self, *_args, **_kwargs):
            return FakeStructuredLLM()

    req = RagQueryRequest(query="Python FastAPI", job_posting_id="job-1")
    scope = CallerScope(user_id="u1", role="internal_recruiter")

    with (
        patch("app.rag.agent.DoxaHybridRetriever.invoke", return_value=[fake_doc]),
        patch("app.rag.agent.get_chat_model", return_value=FakeChatModel()),
    ):
        db = Database()
        a1 = answer_rag_query(db, req, scope)
        a2 = answer_rag_query(db, req, scope)

    assert a1.usage is not None and a1.usage.cache_hit is False
    assert a1.usage.prompt_tokens == 120 and a1.usage.completion_tokens == 45 and a1.usage.total_tokens == 165
    assert a2.usage is not None and a2.usage.cache_hit is True and a2.usage.total_tokens == 0
    _RAG_CACHE.clear()


def test_secure_auth_defaults_and_backend_me_mapping() -> None:
    import asyncio
    from unittest.mock import AsyncMock, MagicMock, patch
    from fastapi import HTTPException
    from app.auth import get_caller_scope
    from app.config import Settings

    s = Settings(_env_file=None)
    assert s.allow_mock_scope is False
    assert s.backend_base_url == "http://localhost:4000"

    with patch("app.auth.get_settings", return_value=s):
        try:
            asyncio.run(get_caller_scope(authorization=None, x_dev_user_id="attacker", x_dev_role="hr_director"))
            assert False, "Expected 401 when ALLOW_MOCK_SCOPE=false"
        except HTTPException as exc:
            assert exc.status_code == 401

        fake_resp = MagicMock()
        fake_resp.status_code = 200
        fake_resp.json.return_value = {"data": {"id": "rec-1", "role": "RECRUITER"}}
        fake_client = MagicMock()
        fake_client.__aenter__ = AsyncMock(return_value=fake_client)
        fake_client.__aexit__ = AsyncMock(return_value=False)
        fake_client.get = AsyncMock(return_value=fake_resp)

        with patch("app.auth.httpx.AsyncClient", return_value=fake_client):
            scope = asyncio.run(get_caller_scope(authorization="Bearer jwt-token"))
        assert scope.user_id == "rec-1"
        assert scope.role == "internal_recruiter"


if __name__ == "__main__":
    test_normalize_french_accent_artifacts()
    test_section_aware_chunking_bilingual()
    test_verify_citations_drops_unverified_quotes()
    test_context_budget_and_edges_first()
    test_invoke_with_retry_handles_transient_then_stops_on_permanent()
    test_contextual_chunk_header()
    test_rag_cache_key_and_invalidation()
    test_telemetry_and_cache_flow()
    test_secure_auth_defaults_and_backend_me_mapping()
    print("All RAG unit tests passed.")
