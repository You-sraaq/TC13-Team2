from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


UserRole = Literal[
    "internal_recruiter",
    "internal_evaluator",
    "operational_assessor",
    "hr_director",
    "manager",
]


class CallerScope(BaseModel):
    user_id: str
    role: UserRole
    bearer_token: str | None = None
    allowed_job_posting_ids: list[str] | None = None
    allowed_application_ids: list[str] | None = None


class OrchestrateRequest(BaseModel):
    """Natural-language multi-operation request for the Orchestrator Assistant."""

    request: str = Field(min_length=3, max_length=3000)
    offer_id: str | None = Field(default=None, max_length=128)
    thread_id: str | None = Field(default=None, max_length=128)
    interview_type: Literal["TECHNICAL", "HR", "MANAGER", "TEST"] = "TECHNICAL"
    duration_minutes: int = Field(default=60, ge=15, le=240)
    preferred_date: str | None = None
    place: str = "Présentiel (Bureau DOXA)"
    preferred_evaluator_ids: list[str] = Field(default_factory=list)
    use_llm_planner: bool = True


class ScheduleEditOverride(BaseModel):
    """Optional coordinator edit when approving a proposed schedule."""

    application_id: str
    evaluator_id: str | None = None
    starts_at: str | None = None
    place: str | None = None


class ApproveOrchestrationRequest(BaseModel):
    """Human-in-the-loop decision before committing interviews and handing off questions."""

    decision: Literal["approve", "edit", "cancel"]
    comment: str | None = Field(default=None, max_length=1000)
    overrides: list[ScheduleEditOverride] = Field(default_factory=list)


class ToolExecutionTrace(BaseModel):
    step: int
    tool_name: str
    agent_target: str
    summary: str
    adapted: bool = False


class CandidateSkillProfile(BaseModel):
    application_id: str
    candidate_name: str
    skills_to_assess: list[str] = Field(default_factory=list)
    focus_gaps: list[str] = Field(default_factory=list)
    criterion_ids: list[str] = Field(default_factory=list)


class ProposedInterviewSlot(BaseModel):
    application_id: str
    candidate_name: str
    evaluator_id: str
    evaluator_name: str
    replaced_unavailable_evaluator_id: str | None = None
    starts_at: str
    ends_at: str
    place: str
    skills_to_assess: list[str] = Field(default_factory=list)
    focus_gaps: list[str] = Field(default_factory=list)
    criterion_ids: list[str] = Field(default_factory=list)


class BookedInterviewRecord(BaseModel):
    interview_id: str
    application_id: str
    candidate_name: str
    evaluator_id: str
    evaluator_name: str
    starts_at: str
    ends_at: str
    place: str
    status: str = "SCHEDULED"


class OperationalEvaluatorBrief(BaseModel):
    """Post-approval question pack delivered to the assigned operational evaluator."""

    interview_id: str
    evaluator_id: str
    evaluator_name: str
    application_id: str
    candidate_name: str
    scheduled_at: str
    place: str
    skills_to_assess: list[str] = Field(default_factory=list)
    focus_gaps: list[str] = Field(default_factory=list)
    questions: list[str] = Field(default_factory=list)


class AuditLogEntry(BaseModel):
    """Structured milestone/audit marker emitted for every critical orchestrator step."""

    timestamp: str
    event: str
    level: Literal["INFO", "WARN", "ERROR"] = "INFO"
    actor: str = "orchestrator"
    message: str
    metadata: dict[str, Any] = Field(default_factory=dict)


class OrchestratorUsage(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    model_calls: int = 0
    wall_seconds: float = 0.0
    budget_exhausted: bool = False


class OrchestratorResponse(BaseModel):
    thread_id: str
    offer_id: str | None = None
    status: Literal[
        "COMPLETED",
        "AWAITING_APPROVAL",
        "CANCELLED",
        "STOPPED_BUDGET",
        "BLOCKED_SECURITY",
        "FAILED",
    ]
    awaiting_approval: bool = False
    selected_agents: list[str] = Field(default_factory=list)
    plan_steps: list[str] = Field(default_factory=list)
    tool_trace: list[ToolExecutionTrace] = Field(default_factory=list)
    adaptation_log: list[str] = Field(default_factory=list)
    audit_logs: list[AuditLogEntry] = Field(default_factory=list)
    skills_assessment: list[CandidateSkillProfile] = Field(default_factory=list)
    proposed_schedule: list[ProposedInterviewSlot] = Field(default_factory=list)
    booked_interviews: list[BookedInterviewRecord] = Field(default_factory=list)
    operational_evaluator_briefs: list[OperationalEvaluatorBrief] = Field(default_factory=list)
    agent_outputs: dict[str, object] = Field(default_factory=dict)
    reply: str
    usage: OrchestratorUsage = Field(default_factory=OrchestratorUsage)
