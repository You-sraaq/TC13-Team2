# DOXA Calm Mediator (Standalone Service)

Standalone LangGraph PV conflict-resolution service for **Stages 8–9** of the Doxa recruitment workflow. Built independently from `agentic/` and `manager_chatbot/` while matching the same stack (FastAPI, LangChain, LangGraph, PostgreSQL + `psycopg_pool`, fail-closed `/api/auth/me` RBAC).

---

## 1. Exact Escalation Conditions (`app/rules.py`)

Deterministic Python rules run **before** any LLM call across the submitted 3-block PVs (`EvaluationPV`):

| Status | Exact Deterministic Trigger Conditions | Flow Behavior |
|---|---|---|
| **`ESCALATE_TO_HR`** | **Any** of:<br>1. **JD version drift**: >1 distinct `jd_version_id` across PVs.<br>2. **Essential skill score gap ≥ 2**: an overlapping `essential` criterion (`scope_status="assigned"`, numeric `1–4` score in ≥2 PVs) has `max(score) - min(score) >= 2`.<br>3. **Opposing overall verdicts on shared criteria**: one PV has `advance` and another has `do_not_advance` **and** they overlap on ≥1 assessed criterion (`not scope_mismatch_only`). | Calls single structured LLM brief → **pauses via LangGraph `interrupt()`** (`awaiting_confirmation=true`) until `approve` / `edit` / `cancel`. |
| **`NEEDS_CLARIFICATION`** | Not `ESCALATE_TO_HR`, **and any** of:<br>1. **Scope mismatch only**: `0` overlapping assessed criteria while overall verdicts differ.<br>2. **Trainable criterion gap ≥ 2** or **trainable objection** (`requirement_type="trainable"` with `score <= 2`).<br>3. **Scoring lens mismatch**: overlapping criteria assessed under different `scoring_lens` values (`reasoning` / `final_output` / `balanced`) with `delta >= 1`.<br>4. **Missing short description** on a decisive/extreme score (`score` in `{1, 4}`, or `score <= 2` paired with `do_not_advance`, and `len(evidence_note.strip()) < 8`).<br>5. **Mild verdict divergence** without major score gaps (e.g. `advance` vs `hold`). | Calls single structured LLM brief → **pauses via LangGraph `interrupt()`** (`awaiting_confirmation=true`) until `approve` / `edit` / `cancel`. |
| **`ALIGNED`** | None of the above conditions triggered. | **0 LLM calls**; sets `ready_for_stage_9=true` and exits straight to Stage 9. |

---

## 2. Agent Workflow Graph (LangGraph Nodes + HR Loop)

```mermaid
flowchart TD
    START(["START / POST /mediator/analyze"]) --> rule_checks["rule_checks (Deterministic Python Rules, 0 tokens)"]
    rule_checks --> ai_summarize["ai_summarize (ALIGNED: 0 LLM calls; Conflict: 1 Qwen4 call + fallback)"]
    ai_summarize -->|status == ALIGNED| finalize_stage_9["finalize_stage_9 (ready_for_stage_9 = true)"]
    finalize_stage_9 --> END_OK(["END (Stage 9 Sign-off)"])

    ai_summarize -->|NEEDS_CLARIFICATION or ESCALATE_TO_HR| hitl_gate["hitl_gate (LangGraph interrupt - awaiting_confirmation = true)"]
    hitl_gate -->|Command resume: approve / edit / cancel| finalize_confirmation["finalize_confirmation (approve/edit -> notified_hr = true; cancel -> false)"]
    finalize_confirmation -->|cancelled| END_CANCEL(["END (No HR Notification)"])
    finalize_confirmation -->|approved or edited| END_PAUSED(["END Graph / Ready for HR Action"])

    END_PAUSED -. "POST /mediator/{thread_id}/resolve (DRH / Coordinator)" .-> hr_resolve{"resolve_hr Decision"}
    hr_resolve -->|proceed_to_stage_9| END_OK
    hr_resolve -->|"ask_reviewers_to_clarify OR targeted_follow_up_interview"| resubmit["Re-submit updated/follow-up PVs on same thread_id"]
    resubmit -.-> rule_checks
```

---

## 3. Scoring-First 3-Block PV Contract (`app/schemas.py`)

Evaluators score quickly using pills (`1 | 2 | 3 | 4 | "NOT_ASSESSED"`) with minimal typing:
1. **Block 1 (`PVMetadata`)**: read-only `pv_id`, `application_id`, `jd_version_id`, `rubric_id`, `interview_type`, `evaluator_id`, `evaluator_role`, `submitted_at`.
2. **Block 2 (`PVKpiRow`)**: `score` (`1–4` or `"NOT_ASSESSED"`), `requirement_type` (`essential` / `trainable`), `scope_status` (`assigned` / `not_assigned`), rubric-pinned `scoring_lens` (default `"balanced"`), and `evidence_note` (required ≥8 chars on extreme scores `1`/`4` or low scores `<= 2` with `do_not_advance`).
3. **Block 3 (`PVOverallAssessment`)**: `overall_verdict` (`advance` / `hold` / `do_not_advance`) + mandatory concise descriptions (`key_strength`, `key_risk_or_gap`, min length 3).

---

## 4. Running Standalone

```powershell
# Ensure shared Postgres container is up (port 5432), then run from training camp13 root:
cd calm_mediator
Copy-Item .env.example .env  # set OPENAI_API_KEY
..\agentic\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8003
```

### API Endpoints
- `GET /health`
- `POST /mediator/analyze` — runs deterministic checks + neutral LLM summary; returns `ConflictBrief` (pauses on `interrupt()` when `NEEDS_CLARIFICATION` or `ESCALATE_TO_HR`)
- `POST /mediator/{thread_id}/confirm` — resumes LangGraph `Command(resume=...)` with `approve | edit | cancel`
- `POST /mediator/{thread_id}/resolve` — HR/Coordinator (`hr_director` / `internal_evaluator`) picks `ask_reviewers_to_clarify`, `targeted_follow_up_interview`, or `proceed_to_stage_9`
- `GET /mediator/{thread_id}` — fetches persisted `ConflictBrief`

### Tests
```powershell
# Unit + Postgres checkpoint tests (offline unit + DB integration)
.\agentic\.venv\Scripts\python.exe -m unittest discover -s calm_mediator/tests -v

# Live Qwen4-35B-A3B pass^3 structured-output eval
.\agentic\.venv\Scripts\python.exe -u .\calm_mediator\tests\eval_mediator_qwen.py
```
