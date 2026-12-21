"""Deterministic RAG evaluation suite (no LLM-as-a-Judge).

Tests against the 40 randomly sampled CVs in tests/sampled_40_cvs.json:
1. Retrieval + section filtering + RBAC isolation + named absence.
2. End-to-end answer_rag_query() with Qwen4-35B-A3B: pass@k, pass^k (N=3),
   verified citations, match_tier, and wall latency.
"""

from __future__ import annotations

import json
import sys
import time
from math import comb
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import get_settings
from app.db.database import Database
from app.rag.agent import answer_rag_query
from app.rag.retriever import DoxaHybridRetriever
from app.schemas import CallerScope, RagQueryRequest


MANIFEST_PATH = Path(__file__).with_name("sampled_40_cvs.json")


def pass_at_k(n: int, c: int, k: int) -> float:
    return 1.0 - comb(n - c, k) / comb(n, k) if n - c >= k else 1.0


def pass_hat_k(n: int, c: int, k: int) -> float:
    return comb(c, k) / comb(n, k)


def run_retrieval_checks(db: Database, manifest: list[dict]) -> None:
    recruiter = CallerScope(
        user_id="eval-recruiter",
        role="internal_recruiter",
        allowed_job_posting_ids=["job-data-analyst-01"],
    )

    # 1. Multi-CV hybrid retrieval on the 40-CV pool
    t0 = time.perf_counter()
    hits = DoxaHybridRetriever(
        db=db,
        scope=recruiter,
        job_posting_id="job-data-analyst-01",
        section_types=["work_experience", "project"],
        top_k=5,
    ).invoke("Python SQL FastAPI")
    dt = time.perf_counter() - t0
    assert len(hits) > 0, "Expected hits for 'Python SQL FastAPI' across 40 CVs"
    assert all(d.metadata["section_type"] in {"work_experience", "project"} for d in hits)
    print(f"[PASS] Retrieval (Python/SQL/FastAPI): {len(hits)} hits in {dt:.2f}s | top={hits[0].metadata['document_id']} ({hits[0].metadata['rerank_score']:.4f})")

    # 2. RBAC isolation on the 40-CV pool (assessor sees only 1 assigned application)
    target_app = manifest[0]["application_id"]
    assessor = CallerScope(
        user_id="eval-assessor",
        role="operational_assessor",
        allowed_application_ids=[target_app],
    )
    scoped_hits = DoxaHybridRetriever(
        db=db,
        scope=assessor,
        top_k=5,
    ).invoke("Python SQL FastAPI Power BI")
    assert all(d.metadata["application_id"] == target_app for d in scoped_hits), "RBAC leak across 40-CV pool!"
    print(f"[PASS] RBAC Isolation across 40 CVs: scoped strictly to {target_app} ({len(scoped_hits)} hits)")

    # 3. Named absence (off-topic query with relevance threshold)
    absent = DoxaHybridRetriever(
        db=db,
        scope=recruiter,
        job_posting_id="job-data-analyst-01",
        min_rerank_score=0.05,
        top_k=5,
    ).invoke("pediatric cardiac surgery")
    assert len(absent) == 0, f"Expected 0 hits for off-topic query, got {[d.metadata['rerank_score'] for d in absent]}"
    print("[PASS] Named Absence: off-topic query filtered out before LLM (0 tokens spent)")


def run_e2e_pass_k(db: Database, trials: int = 3) -> None:
    recruiter = CallerScope(
        user_id="eval-recruiter",
        role="internal_recruiter",
        allowed_job_posting_ids=["job-data-analyst-01"],
    )

    scenarios = [
        {
            "name": "Direct Python/SQL/Web project evidence",
            "req": RagQueryRequest(
                query="Which candidates in the pool have Python, SQL, or web development experience in work_experience or project?",
                job_posting_id="job-data-analyst-01",
                section_types=["work_experience", "project"],
                top_k=5,
            ),
            "expected_tiers": {"strong_direct", "adjacent_or_partial"},
            "require_citations": True,
        },
        {
            "name": "Off-topic named absence (0 LLM calls)",
            "req": RagQueryRequest(
                query="pediatric cardiac surgery",
                job_posting_id="job-data-analyst-01",
                min_rerank_score=0.05,
                top_k=5,
            ),
            "expected_tiers": {"insufficient_evidence"},
            "require_citations": False,
        },
    ]

    for sc in scenarios:
        successes = 0
        latencies: list[float] = []
        tokens: list[int] = []
        for _ in range(trials):
            t0 = time.perf_counter()
            ans = answer_rag_query(db, sc["req"], recruiter, use_cache=False)
            latencies.append(time.perf_counter() - t0)
            tokens.append(ans.usage.total_tokens if ans.usage else 0)
            tier_ok = ans.match_tier in sc["expected_tiers"]
            cit_ok = (len(ans.citations) > 0) if sc["require_citations"] else (len(ans.citations) == 0)
            clean_ok = ans.unverified_quotes_dropped == 0
            if tier_ok and cit_ok and clean_ok:
                successes += 1

        avg_s = sum(latencies) / len(latencies)
        avg_tok = sum(tokens) / len(tokens)
        p_at_3 = pass_at_k(trials, successes, trials)
        p_hat_3 = pass_hat_k(trials, successes, trials)
        print(
            f"[EVAL] {sc['name']}: {successes}/{trials} passed | "
            f"pass@{trials}={p_at_3:.2f} | pass^{trials}={p_hat_3:.2f} | "
            f"avg={avg_s:.2f}s | avg_tokens={avg_tok:.0f}"
        )
        assert successes == trials, f"Scenario '{sc['name']}' failed pass^{trials} ({successes}/{trials})"

    # Cache hit check on the 40-CV pool
    cache_req = scenarios[0]["req"]
    a1 = answer_rag_query(db, cache_req, recruiter, use_cache=True)
    a2 = answer_rag_query(db, cache_req, recruiter, use_cache=True)
    assert a1.usage is not None and a1.usage.cache_hit is False and a1.usage.total_tokens > 0
    assert a2.usage is not None and a2.usage.cache_hit is True and a2.usage.total_tokens == 0
    print(
        f"[PASS] Cache Check (40 CVs): miss={a1.usage.total_tokens} tok ({a1.usage.wall_seconds:.2f}s) -> "
        f"hit=0 tok ({a2.usage.wall_seconds:.4f}s)"
    )


def main() -> None:
    if not MANIFEST_PATH.exists():
        raise FileNotFoundError(f"Manifest not found: {MANIFEST_PATH}")
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    print(f"Loaded manifest with {len(manifest)} sampled CVs.")

    db = Database()
    db.open()
    try:
        run_retrieval_checks(db, manifest)
        settings = get_settings()
        if settings.openai_api_key or settings.google_api_key or settings.groq_api_key:
            run_e2e_pass_k(db, trials=3)
        else:
            print("[SKIP] E2E LLM pass^3 checks skipped (no API key configured in .env).")
    finally:
        db.close()


if __name__ == "__main__":
    main()
