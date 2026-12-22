# Agentic AI services

The AI part of Doxa: four Python services that advise the people in the process. **None of them is merged into `main` yet**: each lives on its own branch, with its own README. This page describes them from those branches and explains how they connect to the backend.

## Overview

| Service | Branch · folder | Port | Helps | Process stage |
| --- | --- | --- | --- | --- |
| Manager chatbot | `feat/manager-chatbot` · `manager_chatbot/` | 8002 | Manager | Writing the recruitment request |
| Hybrid RAG and CV filtering | `feat/post-rag-filtering` · `agentic/` (first version on `feat/agentic-rag`) | 8001 | Recruiter, DRH, evaluators | CV reading, preselection suggestions, questions on CVs |
| Interview scheduler | `feat/interview-scheduler` · `interview_scheduler/` | 8004 | Coordinator | Planning and rescheduling interviews |
| Calm mediator | `feat/calm-mediator` · `calm_mediator/` | 8003 | DRH, coordinator | Disagreements between evaluations |

Common stack: **Python, FastAPI, LangChain, LangGraph, PostgreSQL** (`psycopg_pool`), LLM **Qwen4-35B-A3B through the ETIC AI gateway** (OpenAI-compatible), with Gemini, Groq or a mock as alternatives. Every service checks the user with the backend's `GET /api/auth/me` (`BACKEND_BASE_URL`, default `http://localhost:4000`); the dev fallback `ALLOW_MOCK_SCOPE` is off by default.

```mermaid
flowchart LR
    subgraph Web[Web app]
        M[Manager]:::p
        R[Recruiter]:::p
        C[Coordinator]:::p
        D[DRH]:::p
    end
    API[Doxa API<br/>Node, port 4000]
    CB[Manager chatbot<br/>8002]
    RAG[Hybrid RAG + filtering<br/>8001]
    SCH[Interview scheduler<br/>8004]
    MED[Calm mediator<br/>8003]
    PG[(PostgreSQL + pgvector<br/>AI services, port 5432)]
    M --> API
    R --> API
    C --> API
    D --> API
    API -- /api/assistant/sessions --> CB
    API -- CVs: /ingest/document<br/>questions: /rag/query --> RAG
    RAG -- suggestions: POST /offers/:id/suggestions --> API
    SCH -- evaluators, slots, interviews --> API
    MED -. advice: PUT /applications/:id/mediation .-> API
    CB --- PG
    RAG --- PG
    SCH --- PG
    MED --- PG
    classDef p fill:#fff,stroke:#ea6345
```

The AI services never change a status on their own: they propose, and a person confirms (LangGraph `interrupt()` "human in the loop" in the scheduler and the mediator, Yes / NO of the recruiter for the suggestions, the manager's confirmation for the chatbot).

## 1. Manager chatbot (`manager_chatbot/`)

Conversational intake of the recruitment request (stages 1–2): the manager describes the need in his own words; the agent asks for what is missing and fills a request sheet.

- **Workflow** (LangGraph `StateGraph`): `COLLECT → CHECK → CLARIFY / REVIEW / CONFIRM → FINALIZE`, with deterministic validators and a completeness grid.
- **Safety**: manager input wrapped in `<manager_input>` tags, retry with backoff, one JSON repair attempt, turn and token budgets per session; a database `CHECK` constraint prevents marking an unconfirmed sheet as ready for the DRH.
- **Storage**: PostgreSQL (JSONB), SQLite when `DATABASE_URL` is empty.
- **Endpoints** (under the backend's expected prefix `/api/recruitment-requests`): `POST /sessions`, `GET`/`POST /sessions/{id}/messages`, `GET`/`PATCH /{id}`, `POST /{id}/confirm`, `GET /ready-for-drh`, `GET /{id}/rag-handoff`, `GET /health`.
- **Hand-off to the RAG**: `rag-handoff` maps required skills → `essential_skills`, acquirable skills → `trainable_skills`, version → `jd_version_id`.
- **Backend side, already built**: `/api/assistant/sessions…` forwards to this service (`CHATBOT_URL`), and `POST /api/assistant/sessions/:id/confirm` turns the confirmed sheet into a real draft request of the manager.

## 2. Hybrid RAG and post-RAG filtering (`agentic/`)

Reads the CVs, answers questions with cited evidence, and pre-filters large numbers of applications (400+).

- **Ingestion** (`POST /ingest/document`): PDF (PyMuPDF4LLM), scans and images (RapidOCR, two-column aware), Word (python-docx), text. Section-aware chunks (`work_experience`, `project`, `certification_or_course`, `education`, `skills_list`, `summary`), multilingual embeddings (FastEmbed, 384 dimensions) in PostgreSQL `pgvector`, plus full-text `tsvector`.
- **Retrieval and answers** (`POST /rag/retrieve`, `POST /rag/query`): dense + keyword search merged by reciprocal rank fusion, FlashRank re-ranking, then a structured LLM answer whose citations are checked word for word. With no evidence, it answers "insufficient evidence" without calling the LLM. Exact repeats are cached.
- **Filtering** (`POST /rag/filter`, `GET /rag/filter/jobs/{job_id}`): two stages that match the backend's suggestion model:
  1. `FIELD`: is the candidate in the right field?
  2. `SPECIALTY`: does he have the essential skills?
  Verdict `KEEP` / `REJECT`, score 0–100, reasons and quotes. **Doxa rule**: an essential skill only listed in courses, skills or summary, without work or project proof, caps the score at 45 and rejects. Missing *trainable* skills are reported but never reject a good profile.
- **Access control**: the caller's scope (allowed offers and applications, archives excluded) is applied in SQL before any search; filtering is limited to recruiter, evaluator and DRH roles. The job description version (`jd_version_id`) is pinned so a later edit doesn't leak into a running round.
- **Evaluation**: deterministic precision / recall / F1 / F2 suites, `pass@k`.
- **Backend side, already built**: new CVs are sent to `/ingest/document` when `AGENTIC_URL` is set (`POST /api/documents/:id/index` resends one); `POST /api/assistant/search` forwards questions to `/rag/query`; `POST /api/offers/:id/suggestions` stores the filter results, which the recruiter page already displays.

## 3. Interview scheduler (`interview_scheduler/`)

Plans interviews for the coordinator (stage 7).

- **Workflow**: `prepare_plan` (ranks evaluators by skills, finds common free slots, writes suggested questions) → `hitl_gate` (waits for the coordinator: approve / edit / cancel) → `execute_backend` (creates or changes the interview through the API; on a 409 conflict it proposes again).
- **Rules**: a 15-minute buffer only between interviews sharing a candidate or an evaluator; **two chances per candidate**: after a second refusal it stops (`CHANCES_EXHAUSTED`) and HR decides; an evaluator withdrawal finds a replacement and never costs the candidate a chance.
- **No duplicated data**: evaluators, slots and interviews are read from the backend (`/api/evaluators`, `/api/evaluators/slots`, `/api/interviews`); it only stores its sessions, checkpoints, cache and chance counters.
- **Endpoints**: `POST /scheduler/propose`, `POST /scheduler/chat`, `POST /scheduler/{thread_id}/confirm`, `GET /scheduler/{thread_id}`, `GET /health`.
- **Frontend**: the coordinator page (`/internal-evaluator`) is the mock-up of this assistant.

## 4. Calm mediator (`calm_mediator/`)

Explains disagreements between evaluations before the final decision (stages 8–9).

- **Deterministic rules first** (no LLM): `ESCALATE_TO_HR` (different job description versions, a gap of 2+ on an essential criterion, or opposite verdicts on shared criteria), `NEEDS_CLARIFICATION` (only trainable gaps, different scoring lenses, missing justification of an extreme score, mild divergence), else `ALIGNED` (no LLM call, ready for the decision).
- **On conflict**: one neutral LLM summary, then a pause for the DRH or the coordinator (approve / edit / cancel), then `resolve`: proceed, ask reviewers to clarify, or plan a follow-up interview.
- **Endpoints**: `POST /mediator/analyze`, `POST /mediator/{thread_id}/confirm`, `POST /mediator/{thread_id}/resolve`, `GET /mediator/{thread_id}`, `GET /health`.
- **Backend side, already built**: `RoundCandidate` stores the mediator's advice (`mediationVerdict`, `mediationArguments`, `mediatedAt`) through `PUT /api/applications/:id/mediation`; it is shown as advice and never counts as a vote.

## Running a service (from its branch)

Each README gives the exact steps; the common pattern on Windows:

```powershell
# One PostgreSQL + pgvector container is shared (port 5432): start only one of the compose files.
docker compose -f .\agentic\docker-compose.yml up -d
Copy-Item .\agentic\.env.example .\agentic\.env      # set OPENAI_API_KEY and OPENAI_BASE_URL (ETIC gateway)
cd agentic
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8001
```

The chatbot, the scheduler and the mediator reuse the `agentic` virtual environment and run on 8002, 8004 and 8003. Then set `CHATBOT_URL=http://localhost:8002` and `AGENTIC_URL=http://localhost:8001` in `backend/.env` and restart the API.

Main settings (`.env` of each service): `DATABASE_URL`, `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `LLM_PRIMARY_PROVIDER` / `LLM_PRIMARY_MODEL` (or `LLM_PROVIDER` / `OPENAI_MODEL` for the chatbot), `BACKEND_BASE_URL`, `ALLOW_MOCK_SCOPE`, `CORS_ALLOWED_ORIGINS`; plus embeddings and re-ranker models for the RAG, and time zone, buffer and reschedule limits for the scheduler.

## Before merging into `main`

| Point | Detail |
| --- | --- |
| Take only the service folder | These branches also hold old copies of `backend/` and `front_end/` (with a trailing space, which Windows cannot create). Merge `agentic/`, `manager_chatbot/`, `interview_scheduler/`, `calm_mediator/` only. |
| Score scale | The mediator expects scores 1–4 or `NOT_ASSESSED`; the backend stores whole scores **1–5**. One side must convert. |
| Verdicts | The mediator uses `advance` / `hold` / `do_not_advance`; the backend's final verdicts are `ACCEPT` / `REFUSE` / `INSUFFICIENT_INFO`. |
| Role names | The AI services use their own role names (`internal_recruiter`, `hr_director`, `operational_assessor`…); the backend publishes the mapping at `GET /api/me/scope`. |
| Shared database | The chatbot and the RAG compose files start the same container `doxa-agentic-postgres` on port 5432: run only one, and not on the same port as another PostgreSQL. |
| Docker | The root `compose.yaml` runs the database, the API and the web app only; the AI services would be added as extra services. |
| Secrets | Each service needs its own `.env` with the gateway key; never commit it. |
| Frontend | Replace the mock-ups (manager chatbot, coordinator assistant, DRH popover) with calls to the backend routes listed above. |
