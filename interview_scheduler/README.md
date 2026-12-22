# DOXA Aligned Interview Scheduler (Standalone Service)

Standalone LangGraph interview affectation, rescheduling, and evaluator-question agent aligned with the Doxa Node/Prisma Backend (`/api/evaluators`, `/api/evaluators/slots`, `/api/interviews`, `/api/auth/me`). Runs on **port `8004`**, shares `doxa-agentic-postgres` (`localhost:5432`) **without duplicating candidate/interview tables**, and requires **Recruiter/Coordinator Human-in-the-Loop confirmation** before any booking, cancellation, or reappointment.

---

## 1. Key Fixes & Backend Alignment

- **Zero duplicate domain tables:** Reads evaluators, availabilities, and interviews from Backend (`/api/evaluators`, `/api/evaluators/slots`, `/api/interviews`) and only persists agent sessions (`scheduler_sessions`), LangGraph checkpoints, `llm_cache`, and 2-chance counters (`candidate_interview_chances`).
- **Strict 2-Chance Candidate Rule:**
  1. **1st rendezvous** scheduled (`PROPOSED`).
  2. If candidate refuses (`candidate_refusal`), agent excludes the rejected slot, finds up to 3 alternative slots, pauses for **Recruiter/Coordinator approval**, and books the **2nd chance** (`reschedules_used = 1`).
  3. If candidate refuses the **2nd rendezvous**, automatic re-proposal stops (`CHANCES_EXHAUSTED`) so HR/Recruiter explicitly decides whether to cancel or grant a manual exception.
  4. **Evaluator withdrawal (`evaluator_withdrawal`) never costs a candidate chance**—the agent finds an alternative qualified evaluator and pauses for Recruiter approval.
- **Operational Evaluator Questions:** Automatically prepares `suggestedQuestions` grounded in the assessed skills (`Interview.suggestedQuestions` in Backend Prisma).
- **Parallel Batch Fix:** Unlike the earlier draft, batch conflict checking only enforces the 15-min buffer when two interviews share the **same candidate or evaluator**, allowing unrelated evaluators to run in parallel.

---

## 2. Agent Workflow Graph (LangGraph)

```mermaid
flowchart TD
    START(["START / POST /scheduler/propose or /chat"]) --> prepare_plan["prepare_plan (Matcher + Skill Rank + 2-Chance Guard)"]
    prepare_plan -->|"reschedules >= 1 (candidate_refusal)"| END_EXHAUSTED(["END (CHANCES_EXHAUSTED)"])
    prepare_plan -->|no common slots| END_NONE(["END (NO_SLOTS_FOUND)"])
    prepare_plan -->|valid plan + questions| hitl_gate["hitl_gate (LangGraph interrupt - awaiting_confirmation = true)"]
    hitl_gate -->|"Command resume: approve / edit / cancel"| execute_backend["execute_backend (EVALUATION_COORDINATOR RBAC)"]
    execute_backend -->|"409 conflict & slots remain"| hitl_gate
    execute_backend -->|cancel| END_CANCEL(["END (No Backend Mutation)"])
    execute_backend -->|"approve or edit -> Backend API"| END_DONE(["END (PROPOSED / RESCHEDULED / CANCELLED)"])
```

---

## 3. Candidate 2-Chance & Evaluator Withdrawal Case Flow

```mermaid
flowchart TD
    REQ(["Recruiter or Coordinator Requests Interview"]) --> SLOT1["Rank Evaluators by Skills + Propose Top 3 Slots + Questions"]
    SLOT1 --> GATE1{"Coordinator Approves?"}
    GATE1 -->|Cancel| ABORT1(["No Backend Write"])
    GATE1 -->|Approve| RDV1["1st Rendezvous Created in Backend (PROPOSED, reschedules = 0)"]

    RDV1 -->|Candidate Accepts| CONFIRMED(["CONFIRMED -> Evaluation Starts"])
    RDV1 -->|Evaluator Withdraws| SWAP["Find Backup Evaluator (reschedules stays 0 - No Penalty)"]
    SWAP --> GATE_SWAP{"Coordinator Approves Swap?"}
    GATE_SWAP -->|Approve| RDV1

    RDV1 -->|"Candidate Refuses 1st Rendezvous"| CHECK_CHANCE{"reschedules_used < 1 ?"}
    CHECK_CHANCE -->|"Yes (Chance 2 Allowed)"| SLOT2["Exclude Refused Slot + Find Backup Evaluator / Slots"]
    SLOT2 --> GATE2{"Coordinator Approves 2nd Chance?"}
    GATE2 -->|Approve| RDV2["2nd Rendezvous Booked (reschedules = 1, PROPOSED)"]

    RDV2 -->|Candidate Accepts| CONFIRMED
    RDV2 -->|"Candidate Refuses 2nd Rendezvous"| EXHAUSTED(["CHANCES_EXHAUSTED: Stop Auto-Booking -> Recruiter/HR Cancels or Grants Manual Exception"])
```

---

## 4. Running & Testing

```powershell
# Standalone uvicorn on port 8004
cd interview_scheduler
Copy-Item .env.example .env  # add OPENAI_API_KEY
..\agentic\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8004

# Unit + Postgres checkpoint tests
.\agentic\.venv\Scripts\python.exe -m unittest discover -s interview_scheduler/tests -v
```
