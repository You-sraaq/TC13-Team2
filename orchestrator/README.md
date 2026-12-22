# DOXA Multi-Agent Orchestrator Service (`port 8005`)

Adaptive **Session-3 Multi-Operation AI Orchestrator** that selects across DOXA's Backend APIs and sibling AI agents (`agentic` RAG/Filter, `manager_chatbot`, `calm_mediator`, `interview_scheduler`), adapts dynamically when evaluators or slots are unavailable, enforces Human-in-the-Loop approval before side effects, and delivers tailored questions to each assigned operational evaluator.

---

## 1. Orchestration Flow (Multi-Step + Dynamic Adaptation + HITL)

```mermaid
flowchart TD
    Req["POST /orchestrator/run (CallerScope + Multi-Step Request)"] --> Sec{"Prompt Injection or Role 403?"}
    Sec -->|"Blocked"| Block["BLOCKED_SECURITY / HTTP 403"]
    Sec -->|"Allowed"| Select["Qwen4 Tool-Calling Loop (RunBudget max_calls / max_tokens)"]

    Select -->|"Shortlist Scheduling"| Offer["fetch_offer_and_shortlist (Backend /api/offers + /applications + /requests/:id/grid)"]
    Select -->|"CV Screening"| RagFilter["run_candidate_filtering (agentic :8001 /rag/filter)"]
    Select -->|"PV Conflict"| Mediator["run_pv_mediation (calm_mediator :8003 /mediator/analyze)"]
    Select -->|"Need Brief"| Chatbot["inspect_manager_request (manager_chatbot :8002)"]

    Offer --> Skills["identify_skills_and_gaps (agentic :8001 /rag/query)"]
    Skills --> EvalRank["find_qualified_evaluators (Backend /api/evaluators)"]
    EvalRank --> Slots["check_evaluator_slots (Backend /api/evaluators/slots + Slot Reservation Lock)"]
    Slots -->|"available = false"| Swap["Adapt: Exclude Unavailable Evaluator -> Select Alternative Qualified Evaluator"]
    Swap --> EvalRank
    Slots -->|"available = true"| Stage["propose_interview_schedule (Reserve Non-Conflicting Slot)"]

    Stage --> HitlGate["AWAITING_APPROVAL (0 Bookings Written, 0 Questions Released)"]
    HitlGate -->|"POST /orchestrator/{thread_id}/approve (decision=cancel)"| Cancel["CANCELLED"]
    HitlGate -->|"decision=approve or edit (EVALUATION_COORDINATOR only)"| Questions["Generate Tailored Operational Evaluator Questions (Qwen4 Structured Output + Gaps)"]
    Questions --> Book["POST /api/interviews (Attach criterionIds, preparation, suggestedQuestions)"]
    Book --> Done["COMPLETED + Deliver operational_evaluator_briefs"]
```

---

## 2. Backend Alignment (`origin/main` `TC13-Team2`)

- `GET /api/offers/:id` + `GET /api/requests/:requestId/grid`: fetches offer profile skills and real `EvaluationGrid` `criterionIds`.
- `GET /api/offers/:id/applications?status=PRESELECTED`: fetches shortlisted candidates.
- `GET /api/evaluators` + `GET /api/evaluators/slots`: discovers active evaluators by skill and checks common availability slots.
- `POST /api/interviews`: books interviews strictly after coordinator approval (`EVALUATION_COORDINATOR` / `internal_evaluator` role) using `.strictObject` keys (`applicationId`, `type`, `startsAt`, `durationMinutes`, `place`, `preparation`, `suggestedQuestions`, `evaluators`).
- `POST /orchestrator/run` / `POST /orchestrator/{thread_id}/approve`: emits structured **`audit_logs`** (`REQUEST_RECEIVED`, `TOOL_EXECUTED`, `ADAPTATION_SWAP`, `SLOT_RESERVED`, `HITL_GATE_PAUSED`, `APPROVAL_DECISION`, `INTERVIEW_BOOKED`, `QUESTIONS_GENERATED`, `ORCHESTRATION_COMPLETED`, `SECURITY_BLOCKED`, `BUDGET_EXHAUSTED`) mirrored to `[doxa.orchestrator]` logs without leaking JWTs.
- `POST /api/auth/me`: JWT role verification (`ALLOW_MOCK_SCOPE=false` default fail-closed).

---

## 3. Running & Testing

```powershell
# Offline unit + Postgres persistence tests
.\agentic\.venv\Scripts\python.exe .\orchestrator\tests\test_orchestrator.py

# Live Qwen4-35B-A3B tool-calling + question generation test (requires OPENAI_API_KEY)
$env:LIVE_ORCHESTRATOR = "1"
.\agentic\.venv\Scripts\python.exe .\orchestrator\tests\test_orchestrator.py

# Start FastAPI server (port 8005)
cd orchestrator
..\agentic\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8005
```
