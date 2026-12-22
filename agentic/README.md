# Doxa Agentic AI — Hybrid RAG & Post-RAG Candidate Filtering

Permission-scoped, bilingual (FR/EN) **Hybrid RAG**, **Multi-Format Document Ingestion**, **2-Stage Post-RAG Candidate Filtering (`FIELD` → `SPECIALTY`)**, and **Precision / Recall / F1 Evaluation** service built with **FastAPI**, **LangChain**, **PostgreSQL (`pgvector` + `tsvector`)**, **FastEmbed**, **FlashRank**, **RapidOCR**, and **Qwen4-35B-A3B** (via the ETIC AI Gateway).

---

## 1. Problems Solved (Doxa Audit Alignment)

1. **Real Experience vs. Short Workshops / Sidebar Buzzwords (Inès — Recruiter):**
   - Multi-format section-aware chunking tags `work_experience`, `project`, `certification_or_course`, `education`, `skills_list`, `summary`, and `other` (keeping 2-column PDF/PNG/JPG sidebars and Word tables separated).
   - Post-RAG Stage 2 enforces **`[Règle Doxa]`** deterministically: if an `essential` skill appears *only* in `certification_or_course`, `skills_list`, `education`, or `summary` with zero applied `work_experience`/`project` proof, score is capped at **`<= 45`** and verdict becomes **`REJECT`**.
2. **Trainable Tools Never Auto-Reject Qualified Profiles (Nassim — Manager):**
   - Distinguishes `essential` vs. `trainable` skills (e.g. Power BI, CRM, SAP). Missing `trainable` tools are flagged in `reasons` without tanking qualified candidates below `min_specialty_score`.
3. **Assignment-Scoped RBAC & Archive Isolation (Mehdi — Assessor):**
   - `CallerScope` (`allowed_job_posting_ids`, `allowed_application_ids`, `is_archived = FALSE`) is enforced in **PostgreSQL SQL predicates** before vector/text search or batch filtering, never in prompts. `POST /rag/filter` rejects `manager` and `operational_assessor` with HTTP `403`.
4. **JD Version Pinning (Samira — HR Director):**
   - Filtering and retrieval pin `jd_version_id` so mid-process job-description edits never leak across candidate rounds.

---

## 2. End-to-End Architecture Graphs

### A. Multi-Format Ingestion & Hybrid RAG Query (`POST /ingest/document`, `POST /rag/query`)

```mermaid
flowchart TD
    Upload["CV / JD File (.pdf, .png, .jpg, .docx, .txt, .md)"] --> Detect["parse_document()"]
    Detect -->|"Native PDF"| PyMuPDF["PyMuPDF4LLM + FR Accent Normalizer"]
    Detect -->|"Scanned PDF or Image"| OCR["RapidOCR + 2-Column Gutter Sorter"]
    Detect -->|"Word Document"| DOCX["python-docx (Paragraphs + Column Tables)"]
    Detect -->|"TXT / MD"| Plain["UTF-8 Text Normalizer"]

    PyMuPDF --> Chunk["Section Chunker + Context Headers"]
    OCR --> Chunk
    DOCX --> Chunk
    Plain --> Chunk

    Chunk --> Embed["FastEmbed Multilingual (384-dim)"]
    Embed --> PG[("Postgres: rag_documents & rag_chunks (HNSW + GIN + B-Tree)")]

    Query["POST /rag/query + CallerScope"] --> CacheHit{"Exact Cache Hit?"}
    CacheHit -->|"Yes"| ZeroTok["Return Cached RagAnswer (0 LLM tokens)"]
    CacheHit -->|"No"| SQLScope["SQL RBAC + jd_version_id + Active Filter"]
    SQLScope --> Hybrid["Dense Top-40 + Sparse OR-tsvector Top-40 -> RRF k=60 Top-30"]
    Hybrid --> Rerank["FlashRank Cross-Encoder Cutoff (min_rerank_score)"]
    Rerank -->|"0 chunks survive"| Abstain["insufficient_evidence (0 LLM tokens)"]
    Rerank -->|"Chunks survive"| Prompt["fit_context_budget + edges_first + document_data Tags"]
    Prompt --> Qwen["Qwen4-35B-A3B Structured Output + Retry"]
    Qwen --> Verify["verify_citations() Substring Check + 1-Time Repair"]
    Verify --> OutQuery["RagAnswer + RagUsage Telemetry"]
```

### B. Scale-Safe 2-Stage Post-RAG Filtering for 400+ CVs (`POST /rag/filter`)

```mermaid
flowchart TD
    Req["POST /rag/filter (offer_id, jd_version_id, field, skills)"] --> RBAC{"Role Allowed? (Recruiter / Evaluator / DRH)"}
    RBAC -->|"No"| Err403["HTTP 403 Forbidden"]
    RBAC -->|"Yes"| Uncached{"Uncached CVs > 25 or async_mode=true?"}
    Uncached -->|"Yes"| Async["Return 202 + job_id (Poll GET /rag/filter/jobs/{id})"]
    Uncached -->|"No"| Sync["Run Sync (ThreadPoolExecutor max_workers=4)"]

    Async --> BTree["B-Tree list_scoped_applications + get_chunks_for_application (Bypasses HNSW)"]
    Sync --> BTree

    BTree --> Stage1Cache{"FIELD Cache Hit? (application_id + content_hash + spec_hash)"}
    Stage1Cache -->|"Hit"| KeptGate
    Stage1Cache -->|"Miss"| CpuGate{"pgvector Cosine >= field_cpu_cutoff?"}
    CpuGate -->|"< cutoff (Off-Field)"| CpuReject["Stage 1 REJECT (0 LLM tokens)"]
    CpuGate -->|">= cutoff"| FieldLLM["Stage 1 Qwen4 FIELD Check + Quote Verifier"]
    FieldLLM --> KeptGate{"FIELD Verdict == KEEP?"}

    KeptGate -->|"REJECT"| StopField["Stop Here (Never Enters SPECIALTY)"]
    KeptGate -->|"KEEP"| SpecStage["Stage 2 Qwen4 SPECIALTY Check (Applied vs Training/List)"]

    SpecStage --> InesGuard{"Essential Skill Passive-Only?"}
    InesGuard -->|"Yes"| CapReject["Cap Score <= 45 -> REJECT (Regle Doxa)"]
    InesGuard -->|"No"| NassimFloor{"All Essential Applied + Trainable Gap?"}
    NassimFloor -->|"Yes"| FloorPass["Preserve >= min_specialty_score + Note Gap"]
    NassimFloor -->|"No"| FinalVerdict["KEEP / REJECT + Verified Quotes (<= 20)"]

    CapReject --> SyncOpt
    FloorPass --> SyncOpt
    FinalVerdict --> SyncOpt

    SyncOpt{"sync_to_backend=true?"}
    SyncOpt -->|"Yes"| Chunk100["POST /api/offers/:offerId/suggestions (<= 100 items/batch)"]
    SyncOpt -->|"No"| FinalOut["FilterResponse (FIELD + SPECIALTY + Usage)"]
    Chunk100 --> FinalOut
```

---

## 3. Session 3 AI Engineering Patterns Included

- **Hybrid Retrieval & Reranking (`bm25.py`):** `pgvector` dense cosine + PostgreSQL `tsvector` sparse OR-query + RRF (`k=60`) + `FlashRank` cross-encoder (`app/db/database.py`, `app/rag/reranker.py`).
- **Per-CV B-Tree Scale Lookup:** Uses partial B-Tree index `idx_rag_chunks_prefilter` + in-DB `cosine_score` so 400+ CVs never suffer HNSW `ef_search` neighbor starvation (`app/db/database.py`).
- **CPU-First Pre-Filter (`0` LLM tokens):** Off-field CVs below `field_cpu_cutoff` are deterministically rejected before any LLM call (`app/rag/filter.py`).
- **Context Budget & Edge Placement (`context_budget.py`):** `fit_context_budget()` + `edges_first()` prevents lost-in-the-middle degradation (`app/rag/agent.py`, `app/rag/filter.py`).
- **Prompt Injection Defense (`injection.py`):** Excerpts are wrapped inside `<document_data>` delimiters with explicit untrusted-data system instructions.
- **Structured Grounding & 1-Time Repair (`grounded_answer.py`, `validate_repair.py`):** `.with_structured_output(..., include_raw=True)` + substring quote verification + single-retry repair.
- **Transient Error Backoff (`backoff.py`, `classify_errors.py`) & RunBudget (`budget.py`):** Exponential backoff + jitter on `429/500/502/503/504`, immediate fail on `4xx`, plus thread-safe `RunBudget(max_calls, max_tokens)` for 400-CV batches.
- **Content-Hash Cache (`cache.py`) & Telemetry (`measure.py`):** `_RAG_CACHE` + `_FILTER_CACHE` (automatically invalidated on `/ingest/document`) + `RagUsage` (`prompt_tokens`, `completion_tokens`, `total_tokens`, `wall_seconds`, `cache_hit`, `model_calls`).
- **RBAC & Advisory Gates (`permissions.py`):** Fail-closed `ALLOW_MOCK_SCOPE=false`, SQL `CallerScope`, role guards, and advisory-only `BackendPreselectionSuggestion` (human recruiter confirms `PRESELECTED`/`REFUSED`).
- **Deterministic Evaluations (`pass_k.py`, `eval_suite.py`):** `pass@k` / `pass^k`, `Precision / Recall / F1 / F2` + confusion matrix + `field_cpu_cutoff` calibration (no LLM-as-a-Judge).

---

## 4. API Endpoints (`app/main.py`)

| Method & Path | Purpose | Auth / Notes |
|---|---|---|
| `GET /health` | Service health check | Public |
| `POST /ingest/document` | Parse (`.pdf`, `.png`, `.jpg`, `.docx`, `.txt`, `.md`), chunk, embed, and upsert CV/JD | Invalidates `_RAG_CACHE` & `_FILTER_CACHE` for `job_posting_id`; `404` missing / `400` bad extension |
| `POST /rag/retrieve` | Hybrid retrieval only (`0` LLM tokens) | `CallerScope` RBAC |
| `POST /rag/query` | Hybrid RAG synthesis + verified citations | `CallerScope` RBAC |
| `POST /rag/filter` | 2-stage `FIELD` → `SPECIALTY` pre-filtering + optional Backend sync (`<= 100`/batch) | Restricted to `internal_recruiter`, `internal_evaluator`, `hr_director` (`200` sync or `202` async job) |
| `GET /rag/filter/jobs/{job_id}` | Poll async batch filter job status & result | Same `CallerScope` + offer check |

---

## 5. Project Structure

```text
agentic/
├── docker-compose.yml              # pgvector/pgvector:pg16 container
├── requirements.txt                # FastAPI, LangChain, psycopg, FastEmbed, FlashRank, RapidOCR, python-docx
├── .env.example                    # DB, ETIC AI Gateway (Qwen4-35B-A3B), model & backend config
├── app/
│   ├── config.py                   # Pydantic Settings (ALLOW_MOCK_SCOPE=false, BACKEND_BASE_URL=http://localhost:4000)
│   ├── schemas.py                  # CallerScope, RagQueryRequest/Answer, FilterRequest/Response/JobStatus
│   ├── auth.py                     # JWT -> Backend /api/auth/me (dev header fallback only if ALLOW_MOCK_SCOPE=true)
│   ├── llm.py                      # LangChain model router (OpenAI-compatible ETIC gateway, Google, Groq)
│   ├── main.py                     # FastAPI endpoints (/health, /ingest/document, /rag/retrieve, /rag/query, /rag/filter)
│   ├── db/
│   │   ├── schema.sql              # rag_documents + rag_chunks (HNSW + GIN + partial B-Tree idx_rag_chunks_prefilter)
│   │   └── database.py             # ConnectionPool + RBAC pre-filtered Hybrid RRF + B-Tree per-CV fetch & cosine score
│   └── rag/
│       ├── parser.py               # Multi-format parser (PyMuPDF4LLM, RapidOCR + 2-col sorter, python-docx, txt/md, Docling fallback)
│       ├── chunker.py              # Bilingual FR/EN section-aware chunker
│       ├── embeddings.py           # Local FastEmbed multilingual embeddings (384-dim)
│       ├── ingest.py               # Hash-deduped ingestion + contextual headers
│       ├── reranker.py             # Local FlashRank CPU reranker
│       ├── retriever.py            # LangChain BaseRetriever (DoxaHybridRetriever)
│       ├── agent.py                # Query budget, edges_first, retry, verify_citations, repair, cache
│       ├── filter.py               # 2-stage FIELD -> SPECIALTY engine, Doxa rules, RunBudget, cache, async jobs, Backend chunked sync
│       └── metrics.py              # Binary classification metrics (TP/FP/TN/FN, Precision, Recall, F1, F2) + cutoff sweep
├── scripts/
│   └── ingest_cv_dir.py            # Batch CV CLI (--limit, --random, --seed, --manifest-out, --force)
└── tests/
    ├── test_rag_unit.py            # Unit tests (normalizer, chunker, verifier, retry, budget, cache, auth defaults)
    ├── test_annex_rag.py           # 3 Annex integration tests (Inès, Mehdi, Samira)
    ├── test_multiformat.py         # Multi-format ingestion tests (DOCX 2-col tables, PNG/scanned PDF OCR, TXT/MD, 400/404 errors)
    ├── test_filter.py              # 2-stage filtering, Inès/Nassim rules, 400-CV async+cache+Backend-100 scale, 49-CV real Postgres
    ├── eval_rag.py                 # 40-CV Q&A RAG eval (pass^3, RBAC, named absence, cache)
    ├── eval_filter_metrics.py      # 16-CV Precision/Recall/F1 eval (--live for Qwen4) + 49-CV real Postgres CPU cutoff sweep
    └── sampled_40_cvs.json         # Reproducible manifest of 40 randomly sampled CVs (seed=42)
```

---

## 6. Quick Start & Running Tests

```powershell
# 1. Start PostgreSQL + pgvector (shares container/port 5432 with manager_chatbot — start only one)
docker compose -f .\agentic\docker-compose.yml up -d

# 2. Configure env (add OPENAI_API_KEY, keep ALLOW_MOCK_SCOPE=false in shared/prod)
Copy-Item .\agentic\.env.example .\agentic\.env

# 3. Install dependencies
.\agentic\.venv\Scripts\python.exe -m pip install -r .\agentic\requirements.txt

# 4. Run all automated test & evaluation suites
.\agentic\.venv\Scripts\python.exe .\agentic\tests\test_rag_unit.py
.\agentic\.venv\Scripts\python.exe .\agentic\tests\test_multiformat.py
.\agentic\.venv\Scripts\python.exe .\agentic\tests\test_annex_rag.py
.\agentic\.venv\Scripts\python.exe .\agentic\tests\test_filter.py
.\agentic\.venv\Scripts\python.exe .\agentic\tests\eval_filter_metrics.py

# Optional live Qwen4 evaluations (requires OPENAI_API_KEY + outbound network)
.\agentic\.venv\Scripts\python.exe -u .\agentic\tests\eval_rag.py
.\agentic\.venv\Scripts\python.exe -u .\agentic\tests\eval_filter_metrics.py --live

# 5. Start FastAPI server (http://localhost:8001/docs)
cd agentic
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8001
```

---

## 7. Observed Benchmarks & Evaluation Numbers

| Suite / Scenario | Scope | Key Observed Result |
|---|---|---|
| **`test_rag_unit.py`** | FR normalizer, chunker, citations, retry, cache, RBAC auth | All unit tests passed |
| **`test_annex_rag.py`** | Inès (section isolation), Mehdi (RBAC), Samira (`jd_version_id`) | 3/3 annex tests passed against live Postgres |
| **`test_multiformat.py`** | `.docx` 2-col table, `.png` & scanned `.pdf` OCR, `.txt`/`.md`, `400`/`404` | All multi-format RAG tests passed |
| **`test_filter.py` (400-CV Scale)** | Async `202` job, `40` incremental cache hits, `250`-item `[100,100,50]` Backend sync | Passed (`>= 200` off-field CVs stopped at `0` LLM tokens) |
| **`test_filter.py` (Real Postgres)** | 49 ingested CVs under `job-data-analyst-01` / `jd-v1` (mocked LLM) | `field_kept=49`, `specialty_kept=28` (Inès guard caught 21), `0.70s` wall |
| **`eval_filter_metrics.py --live`** | 16 labeled bilingual CVs on live **`Qwen4-35B-A3B`** | End-to-End **`P=1.000`, `R=1.000`, `F1=1.000`, `F2=1.000`**, `Acc=1.000` (`6.48s`) |
| **Postgres CPU Cutoff Sweep** | 49 real CVs + 10 off-field negatives across thresholds | `cutoff=0.20`: `F1=0.980`; **`cutoff=0.30–0.35`: `F1=1.000`, `F2=1.000`** |
| **`eval_rag.py`** | 40 sampled CVs Q&A on live **`Qwen4-35B-A3B`** | `pass@3=1.00`, `pass^3=1.00`, Named Absence `0` LLM tokens, Cache Hit `0` tokens |
