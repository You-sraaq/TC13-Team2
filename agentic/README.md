# Doxa Agentic AI — Hybrid RAG Architecture

Permission-scoped, bilingual (FR/EN) Hybrid RAG service built with **FastAPI**, **LangChain**, **PostgreSQL (`pgvector` + `tsvector`)**, **FastEmbed**, **FlashRank**, and **Qwen4-35B-A3B** (via the ETIC AI Gateway).

---

## 1. Problems This RAG Solves (Doxa Audit)

1. **Real Experience vs. Short Workshops (Inès — Recruiter):** Separates `work_experience` and `project` sections from `certification_or_course` (e.g., 2-day Power BI courses) using section-aware chunking + cross-encoder reranking.
2. **Assignment-Scoped RBAC & Archive Isolation (Mehdi — Assessor):** Enforces `CallerScope` (`allowed_job_posting_ids`, `allowed_application_ids`) and `is_archived = FALSE` in **SQL before ranking**, never in prompts.
3. **JD Version Pinning (Samira — HR Director):** Filters by `jd_version_id` so mid-process JD edits never leak across evaluation rounds.

---

## 2. How the Pipeline Works

### Phase A — Offline Ingestion (`app/rag/parser.py`, `chunker.py`, `ingest.py`)
1. **Parse PDFs:** `PyMuPDF4LLM` extracts page-anchored Markdown (with optional `Docling` fallback) and normalizes French accent artifacts (`D ́eveloppeuse` → `Développeuse`).
2. **Section-Aware Chunking:** Detects FR/EN headers (including Markdown tables) and tags chunks as `work_experience`, `project`, `certification_or_course`, `education`, `skills_list`, `summary`, or `other`.
3. **Contextual Chunk Headers (0 LLM tokens):** Prepends `[Candidate: <name> | Section: <section_type> | Page: <page>]` before indexing so page-2 bullets retain candidate & section context.
4. **Dual Index in Postgres:** Stores 384-dim `FastEmbed` multilingual vectors (`HNSW` cosine index) + `tsvector` (`GIN` index) + `B-Tree` RBAC pre-filter index in `rag_documents` and `rag_chunks`.

### Phase B — Online Role-Scoped Query (`app/rag/retriever.py`, `reranker.py`, `agent.py`)
1. **SQL Pre-Filter (`CallerScope`):** Filters out archived, unassigned, or wrong-version chunks before any similarity search runs.
2. **Hybrid Retrieval + RRF (`k=60`):** Fetches Dense Top 40 (`pgvector`) + Sparse Top 40 (`tsvector` OR-query) and merges them with Reciprocal Rank Fusion into Top 30.
3. **Cross-Encoder Reranking & Named Absence:** `FlashRank` (`ms-marco-MultiBERT-L-12`, CPU) reranks Top 30 → Top `k`. Chunks below `min_rerank_score` (`0.0005`) are dropped; if 0 survive, returns `insufficient_evidence` with **0 LLM tokens**.
4. **Context Budget & Edge Placement:** Keeps chunks within `max_context_tokens=3000` and reorders via `edges_first()` so the best chunks sit at the start and end (avoiding "lost in the middle").
5. **Spotlighting & Grounded Synthesis:** Wraps chunks in `<document_data>` delimiters and calls `ChatOpenAI` (`Qwen4-35B-A3B`) with `.with_structured_output(RagAnswer, include_raw=True)`.
6. **Citation Verifier & 1-Time Repair:** `verify_citations()` checks every `chunk_id` and substring match in Python (normalizing markdown noise). If all quotes fail, it runs **one** repair call; otherwise unverified quotes are dropped.
7. **Reliability, Telemetry & Cache:**
   - Exponential backoff + full jitter on transient gateway errors (`429`, `500`, `502`, `503`, `504`, `TimeoutError`); never retries `400/401/403/404`.
   - Logs `prompt_tokens`, `completion_tokens`, `total_tokens`, and `wall_seconds` in `RagAnswer.usage`.
   - Exact-match in-memory cache (`600s` TTL) keyed by `(query, CallerScope, filters)`, automatically invalidated per `job_posting_id` when `POST /ingest/document` indexes a new/updated file.

---

## 3. Project Structure

```text
agentic/
├── docker-compose.yml         # pgvector/pgvector:pg16 container
├── requirements.txt           # FastAPI, LangChain, LangGraph, psycopg, FastEmbed, FlashRank
├── .env.example               # DB, ETIC AI Gateway (Qwen4-35B-A3B), model & backend config
├── app/
│   ├── config.py              # Pydantic Settings (resolves agentic/.env)
│   ├── schemas.py             # CallerScope, RagQueryRequest, RagAnswer, RagUsage, Citation
│   ├── auth.py                # JWT -> Backend /me/scope (with dev header fallback)
│   ├── llm.py                 # LangChain router (OpenAI-compatible ETIC gateway, Google, Groq)
│   ├── main.py                # FastAPI: /health, /ingest/document, /rag/retrieve, /rag/query
│   ├── db/
│   │   ├── schema.sql         # rag_documents + rag_chunks (HNSW + GIN + partial B-Tree)
│   │   └── database.py        # ConnectionPool + RBAC pre-filtered Hybrid RRF SQL
│   └── rag/
│       ├── parser.py          # PyMuPDF4LLM + FR accent normalizer
│       ├── chunker.py         # Bilingual FR/EN section-aware chunker
│       ├── embeddings.py      # Local FastEmbed multilingual embeddings
│       ├── ingest.py          # Hash-deduped ingestion + contextual headers
│       ├── reranker.py        # Local FlashRank CPU reranker + min_score cutoff
│       ├── retriever.py       # LangChain BaseRetriever (DoxaHybridRetriever)
│       └── agent.py           # Budget, edges_first, retry, verify_citations, repair, cache
├── scripts/
│   └── ingest_cv_dir.py       # Batch CV CLI (--limit, --random, --seed, --manifest-out, --force)
└── tests/
    ├── test_rag_unit.py       # Unit tests (normalizer, chunker, verifier, retry, budget, cache)
    ├── test_annex_rag.py      # 3 Annex integration tests (Ines, Mehdi, Samira)
    ├── sampled_40_cvs.json    # Reproducible manifest of 40 randomly sampled CVs (seed=42)
    └── eval_rag.py            # Deterministic 40-CV eval (pass^3, RBAC, named absence, cache)
```

---

## 4. Quick Start & Verification

```powershell
# 1. Start PostgreSQL + pgvector
docker compose -f .\agentic\docker-compose.yml up -d

# 2. Configure env (copy and add your OPENAI_API_KEY)
Copy-Item .\agentic\.env.example .\agentic\.env

# 3. Install dependencies
.\agentic\.venv\Scripts\python.exe -m pip install -r .\agentic\requirements.txt

# 4. Ingest 40 random CVs (or omit --limit/--random for all CVs)
.\agentic\.venv\Scripts\python.exe .\agentic\scripts\ingest_cv_dir.py --limit 40 --random --seed 42 --manifest-out .\agentic\tests\sampled_40_cvs.json

# 5. Run tests
.\agentic\.venv\Scripts\python.exe .\agentic\tests\test_rag_unit.py
.\agentic\.venv\Scripts\python.exe .\agentic\tests\test_annex_rag.py
.\agentic\.venv\Scripts\python.exe -u .\agentic\tests\eval_rag.py

# 6. Start FastAPI server (http://localhost:8001/docs)
cd agentic
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8001
```

### Observed Benchmark (40 Sampled CVs + `Qwen4-35B-A3B`)
- **Unit & Annex Tests:** `test_rag_unit.py` passed (8/8); `test_annex_rag.py` passed (Inès, Mehdi, Samira).
- **40-CV `eval_rag.py`:** `pass@3 = 1.00`, `pass^3 = 1.00`, `avg = 14.13s`, `avg_tokens = 2997`.
- **Named Absence:** `0` LLM tokens (`avg = 2.49s` retrieval-only stop).
- **Exact-Match Cache:** Miss `2997` tokens (`9.13s`) → Hit `0` tokens (`0.0001s`).
