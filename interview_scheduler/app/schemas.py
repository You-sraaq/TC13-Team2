from __future__ import annotations

from datetime import date, datetime, time
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


UserRole = Literal[
    "internal_recruiter",
    "internal_evaluator",
    "operational_assessor",
    "hr_director",
    "manager",
]
BackendInterviewType = Literal["HR", "TECHNICAL", "TEST", "MANAGER"]
BackendInterviewStatus = Literal[
    "PROPOSED",
    "CONFIRMED",
    "TO_RESCHEDULE",
    "COMPLETED",
    "CANCELLED",
]
SchedulerAction = Literal[
    "schedule",
    "reschedule",
    "cancel",
    "candidate_refusal",
    "evaluator_withdrawal",
    "list",
]
ConfirmationDecision = Literal["approve", "edit", "cancel"]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class CallerScope(BaseModel):
    user_id: str
    role: UserRole
    bearer_token: str | None = None


class EvaluatorAssignmentSpec(StrictModel):
    evaluatorId: str
    criterionIds: list[str] = Field(min_length=1)


class SchedulerIntentLLM(BaseModel):
    """Structured intent extracted from natural-language recruiter requests."""

    action: SchedulerAction = "schedule"
    application_id: str | None = None
    interview_id: str | None = None
    interview_type: BackendInterviewType = "TECHNICAL"
    required_skills: list[str] = Field(default_factory=list)
    evaluator_ids: list[str] = Field(default_factory=list)
    criterion_ids: list[str] = Field(default_factory=list)
    preferred_date: date | None = None
    preferred_time: time | None = None
    duration_minutes: int = Field(default=60, ge=15, le=480)
    place: str = "Visio (lien généré)"
    preparation: str | None = None
    reason: str | None = None


class InterviewQuestionsLLM(BaseModel):
    """Structured operational evaluator interview questions generated on approval."""

    questions: list[str] = Field(min_length=2, max_length=10)


class CandidateSlotOption(BaseModel):
    rank: int = Field(ge=1)
    starts_at: datetime
    ends_at: datetime
    evaluator_ids: list[str]
    evaluator_names: list[str] = Field(default_factory=list)
    skill_matches: list[str] = Field(default_factory=list)
    daily_load_sum: int = 0
    distance_seconds: float = 0.0


class SchedulerUsage(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    model_calls: int = 0
    wall_seconds: float = 0.0


class ChatScheduleRequest(StrictModel):
    message: str = Field(min_length=1, max_length=4000)
    thread_id: str | None = None
    application_id: str | None = None
    interview_id: str | None = None
    criterion_ids: list[str] = Field(default_factory=list)
    required_skills: list[str] = Field(default_factory=list)
    place: str | None = None


class ProposeScheduleRequest(StrictModel):
    action: Literal["schedule", "reschedule", "cancel", "candidate_refusal", "evaluator_withdrawal"]
    application_id: str
    interview_id: str | None = None
    interview_type: BackendInterviewType = "TECHNICAL"
    required_skills: list[str] = Field(default_factory=list)
    criterion_ids: list[str] = Field(default_factory=list)
    evaluator_ids: list[str] = Field(default_factory=list)
    duration_minutes: int = Field(default=60, ge=15, le=480)
    preferred_date: date | None = None
    preferred_time: time | None = None
    place: str = "Visio"
    preparation: str | None = None
    reason: str | None = None
    allow_manual_exception: bool = False
    thread_id: str | None = None


class ConfirmScheduleRequest(StrictModel):
    decision: ConfirmationDecision
    selected_rank: int = Field(default=1, ge=1, le=10)
    edited_place: str | None = None
    edited_reason: str | None = None
    edited_questions: list[str] | None = None
    comment: str | None = None


class ScheduleBrief(BaseModel):
    thread_id: str
    action: SchedulerAction
    application_id: str | None = None
    interview_id: str | None = None
    interview_type: BackendInterviewType = "TECHNICAL"
    status: Literal[
        "AWAITING_CONFIRMATION",
        "COMPLETED",
        "CANCELLED",
        "CHANCES_EXHAUSTED",
        "NO_SLOTS_FOUND",
        "BLOCKED",
        "INFO",
    ]
    proposed_slots: list[CandidateSlotOption] = Field(default_factory=list)
    selected_slot: CandidateSlotOption | None = None
    evaluator_ids: list[str] = Field(default_factory=list)
    criterion_ids: list[str] = Field(default_factory=list)
    suggested_questions: list[str] = Field(default_factory=list)
    candidate_reschedules_used: int = 0
    candidate_chances_remaining: int = 2
    awaiting_confirmation: bool = False
    confirmed_by: str | None = None
    confirmation_comment: str | None = None
    backend_result: dict[str, Any] | None = None
    executed_steps: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    reply: str
    blocked_by_security: bool = False
    usage: SchedulerUsage | None = None
