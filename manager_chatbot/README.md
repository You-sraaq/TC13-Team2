# DOXA Manager Requirements Chatbot — Aligned Python Stack

Stage 1–2 conversational intake agent aligned with the `agentic/` RAG stack (**FastAPI**, **LangChain**, **LangGraph**, **PostgreSQL**, and **Qwen4-35B-A3B** via the ETIC AI Gateway), kept standalone until integration.

---

## Stack & Architecture (Aligned with `agentic/`)

- **API & Runtime:** Python + FastAPI (`python_app/api.py`, `python_app/server.py`) + CORS
- **Orchestration:** `LangGraph` `StateGraph` (`COLLECT → CHECK → CLARIFY / REVIEW / CONFIRM → FINALIZE`) with deterministic `validators.py` guards
- **LLM Router:** Unified `LangChainChatProvider` supporting `openai` (ETIC `Qwen4-35B-A3B`), `gemini`, `groq`, and `mock`
- **Persistence:** PostgreSQL (`psycopg_pool` + `JSONB` + DB `CHECK` constraint blocking unconfirmed `ready_for_drh`), with SQLite fallback when `DATABASE_URL` is unset
- **Auth:** Backend `/api/auth/me` JWT verification (`BACKEND_BASE_URL=http://localhost:4000`, `ALLOW_MOCK_SCOPE=false` by default) with opt-in `X-Dev-*` / `x-user-*` dev fallback (`MANAGER` ↔ `manager`, `DRH` / `hr_director` ↔ `drh`)
- **Session-3 Controls:** `<manager_input>` spotlighting, bounded exponential backoff + jitter on transient errors, 1-time JSON repair, per-turn token/latency telemetry, and per-session turn/token budgets
- **Stage 3/6 Handoff:** `GET /api/recruitment-requests/{id}/rag-handoff` maps `required` → `essential_skills`, `acquirable` → `trainable_skills`, and `version` → `jd_version_id` (`jd-v{version}`)

---

## Quick Start

```powershell
# 1. Start PostgreSQL (shares container `doxa-agentic-postgres` and port 5432 with `agentic/` — start only ONE)
docker compose -f .\manager_chatbot\docker-compose.yml up -d

# 2. Configure env
Copy-Item .\manager_chatbot\.env.example .\manager_chatbot\.env

# 3. Run FastAPI server (http://localhost:8002/docs)
cd manager_chatbot
..\agentic\.venv\Scripts\uvicorn.exe python_app.server:app --reload --port 8002

# 4. Or run terminal CLI
..\agentic\.venv\Scripts\python.exe -m python_app.main

# 5. Run unit + Postgres persistence tests
..\agentic\.venv\Scripts\python.exe -m unittest discover -s python_app/tests -v

# 6. Run live Qwen4 pass^3 eval
..\agentic\.venv\Scripts\python.exe -u python_app\tests\eval_manager_qwen.py
```
