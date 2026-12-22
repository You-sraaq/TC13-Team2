from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


UserRole = Literal[
    "internal_recruiter",
    "internal_evaluator",
    "operational_assessor",
    "hr_director",
    "manager",
]
InterviewType = Literal["hr", "technical", "manager", "role_play", "follow_up"]
EvaluatorRole = Literal["operational_assessor", "manager", "internal_evaluator", "hr_director"]
RequirementType = Literal["essential", "trainable"]
ScopeStatus = Literal["assigned", "not_assigned"]
ScoringLens = Literal["reasoning", "final_output", "balanced"]
OverallVerdict = Literal["advance", "hold", "do_not_advance"]
MediationStatus = Literal["ALIGNED", "NEEDS_CLARIFICATION", "ESCALATE_TO_HR"]
ConfirmationDecision = Literal["approve", "edit", "cancel"]
HRResolutionAction = Literal[
    "ask_reviewers_to_clarify",
    "targeted_follow_up_interview",
    "proceed_to_stage_9",
]


class CallerScope(BaseModel):
    user_id: str
    role: UserRole


class PVMetadata(BaseModel):
    """Block 1: Auto-filled, read-only provenance metadata."""

    pv_id: str
    application_id: str
    jd_version_id: str
    rubric_id: str
    interview_type: InterviewType
    evaluator_id: str
    evaluator_role: EvaluatorRole
    submitted_at: datetime


class PVKpiRow(BaseModel):
    """Block 2: Pinned KPI row (score 1-4 or NOT_ASSESSED + rubric-pinned lens + optional/conditional note)."""

    criterion_id: str
    label: str
    requirement_type: RequirementType
    scope_status: ScopeStatus = "assigned"
    score: Literal[1, 2, 3, 4, "NOT_ASSESSED"]
    scoring_lens: ScoringLens = "balanced"
    evidence_note: str = ""


class PVOverallAssessment(BaseModel):
    """Block 3: Decision strip requiring concise overall descriptions."""

    overall_verdict: OverallVerdict
    key_strength: str = Field(min_length=3)
    key_risk_or_gap: str = Field(min_length=3)
    follow_up_criterion: str | None = None


class EvaluationPV(BaseModel):
    """Fixed 3-block PV shared by assessors and managers."""

    metadata: PVMetadata
    kpi_rows: list[PVKpiRow] = Field(min_length=1)
    overall: PVOverallAssessment


class ScoreGapDetail(BaseModel):
    criterion_id: str
    label: str
    requirement_type: RequirementType
    scores: dict[str, int]
    delta: int


class DeterministicConflictCheck(BaseModel):
    jd_version_ids: list[str]
    jd_version_mismatch: bool
    overlapping_criterion_ids: list[str]
    scope_mismatch_only: bool
    verdict_divergence: bool
    score_gaps: list[ScoreGapDetail] = Field(default_factory=list)
    scoring_lens_gaps: list[str] = Field(default_factory=list)
    missing_evidence_notes: list[str] = Field(default_factory=list)
    trainable_objections: list[str] = Field(default_factory=list)
    recommended_status: MediationStatus
    trigger_reasons: list[str] = Field(default_factory=list)


class MediatorSummaryLLM(BaseModel):
    """Single structured LLM call output summarizing tension neutrally."""

    summary_lines: str = Field(
        description="Calm, neutral 2-3 line summary of what reviewers agree/disagree on without picking a winner."
    )
    open_question: str = Field(
        description="One targeted open question for HR or reviewers to verify before deciding."
    )
    suggested_hr_action: HRResolutionAction


class MediatorUsage(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    model_calls: int = 0
    wall_seconds: float = 0.0


class ConflictBrief(BaseModel):
    thread_id: str
    application_id: str
    status: MediationStatus
    trigger_reasons: list[str]
    deterministic_check: DeterministicConflictCheck
    summary_lines: str
    open_question: str
    suggested_hr_action: HRResolutionAction
    awaiting_confirmation: bool = False
    confirmation_decision: ConfirmationDecision | None = None
    confirmation_comment: str | None = None
    confirmed_by: str | None = None
    notified_hr: bool = False
    hr_resolution: HRResolutionAction | None = None
    follow_up_criterion: str | None = None
    hr_note: str | None = None
    resolved_by: str | None = None
    ready_for_stage_9: bool = False
    usage: MediatorUsage | None = None


class MediateRequest(BaseModel):
    application_id: str
    pvs: list[EvaluationPV] = Field(min_length=2)
    thread_id: str | None = None


class ConfirmMediationRequest(BaseModel):
    decision: ConfirmationDecision
    edited_summary: str | None = None
    edited_question: str | None = None
    comment: str | None = None


class HRResolutionRequest(BaseModel):
    action: HRResolutionAction
    target_criterion_id: str | None = None
    note: str | None = None
