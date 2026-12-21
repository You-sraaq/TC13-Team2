"""Typed models shared by the workflow, providers, and SQLite repositories."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any, Literal, Protocol
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

WorkflowStep = Literal["COLLECT", "CHECK", "CLARIFY", "REVIEW", "CONFIRM", "FINALIZE"]
RequestStatus = Literal["in_progress", "review", "ready_for_drh"]
RecruitmentMotif = Literal["depart", "creation", "hausse_activite"]
ConditionalFieldDecision = Literal["not_applicable", "no_preference"]
ConditionalFieldKey = Literal[
    "tools", "languages", "contractType", "experienceMinYears", "education", "targetStartDate"
]
ManagerIntent = Literal["provide_info", "modify", "confirm", "reject_or_reopen", "ask_question", "unclear"]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


FinalSkillText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2)]
FinalMissionText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
NonEmptyText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
DistributionKey = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
DistributionCount = Annotated[int, Field(ge=1)]
ExperienceYears = Annotated[int, Field(ge=0, le=40)]


class ConditionalFieldDecisions(StrictModel):
    tools: ConditionalFieldDecision | None = None
    languages: ConditionalFieldDecision | None = None
    contract_type: Literal["no_preference"] | None = Field(default=None, alias="contractType")
    experience_min_years: ConditionalFieldDecision | None = Field(default=None, alias="experienceMinYears")
    education: ConditionalFieldDecision | None = None
    target_start_date: ConditionalFieldDecision | None = Field(default=None, alias="targetStartDate")

    def explicit_dict(self) -> dict[str, str]:
        return self.model_dump(by_alias=True, exclude_none=True)


class RecruitmentDraft(StrictModel):
    motif: RecruitmentMotif | None = None
    motif_detail: str | None = Field(default=None, alias="motifDetail")
    title: str | None = None
    headcount: int | None = None
    department: str | None = None
    missions: list[str] = Field(default_factory=list)
    required_skills: list[str] = Field(default_factory=list, alias="requiredSkills")
    desirable_skills: list[str] = Field(default_factory=list, alias="desirableSkills")
    acquirable_skills: list[str] = Field(default_factory=list, alias="acquirableSkills")
    unclear_skills: list[str] = Field(default_factory=list, alias="unclearSkills")
    conditional_answers: ConditionalFieldDecisions = Field(default_factory=ConditionalFieldDecisions, alias="conditionalAnswers")
    experience_min_years: int | None = Field(default=None, alias="experienceMinYears")
    experience_flexible: bool | None = Field(default=None, alias="experienceFlexible")
    experience_level_label: str | None = Field(default=None, alias="experienceLevelLabel")
    education: str | None = None
    tools: list[str] = Field(default_factory=list)
    languages: list[str] = Field(default_factory=list)
    locations: list[str] = Field(default_factory=list)
    location_distribution: dict[str, int] | None = Field(default=None, alias="locationDistribution")
    work_mode: Literal["onsite", "hybrid", "remote"] | None = Field(default=None, alias="workMode")
    contract_type: str | None = Field(default=None, alias="contractType")
    target_start_date: str | None = Field(default=None, alias="targetStartDate")
    notes: str | None = None

    def to_dict(self, *, exclude_none: bool = False) -> dict[str, Any]:
        return self.model_dump(by_alias=True, exclude_none=exclude_none)


class RecruitmentDraftPatch(RecruitmentDraft):
    """Structured output shape; callers use model_fields_set to preserve omission."""


class AmbiguityIssue(StrictModel):
    field: str
    term: str
    reason: str
    suggested_question: str = Field(alias="suggestedQuestion")


class InconsistencyIssue(StrictModel):
    code: str
    fields: list[str]
    message: str
    severity: Literal["blocking", "warning"]
    suggested_question: str = Field(alias="suggestedQuestion")


class ClarificationEntry(StrictModel):
    field: str
    question: str
    answer: str
    answered_at: datetime = Field(alias="answeredAt")


FieldEvaluationStatus = Literal["ABSENT", "VAGUE", "PRECISE", "NOT_APPLICABLE", "NO_PREFERENCE", "CONTRADICTORY"]


class FieldEvaluation(StrictModel):
    field: str
    tier: Literal["required", "conditional", "optional"]
    status: FieldEvaluationStatus
    reason: str | None = None


class CompletenessValidationResult(StrictModel):
    passed: bool
    missing_required_fields: list[str] = Field(alias="missingRequiredFields")
    missing_conditional_fields: list[str] = Field(alias="missingConditionalFields")


class QualityValidationResult(StrictModel):
    passed: bool
    ambiguities: list[AmbiguityIssue]
    inconsistencies: list[InconsistencyIssue]
    field_evaluations: list[FieldEvaluation] = Field(alias="fieldEvaluations")


class ValidationReport(StrictModel):
    is_complete: bool = Field(alias="isComplete")
    missing_fields: list[str] = Field(alias="missingFields")
    missing_conditional_fields: list[str] = Field(alias="missingConditionalFields")
    ambiguities: list[AmbiguityIssue]
    inconsistencies: list[InconsistencyIssue]
    blocking_issues_count: int = Field(alias="blockingIssuesCount")
    has_unclear_skills: bool = Field(alias="hasUnclearSkills")
    next_priority_field: str | None = Field(alias="nextPriorityField")
    next_question_reason: str | None = Field(alias="nextQuestionReason")
    level1_completeness: CompletenessValidationResult = Field(alias="level1Completeness")
    level2_quality: QualityValidationResult = Field(alias="level2Quality")


class FinalContext(StrictModel):
    motif: RecruitmentMotif
    motif_detail: NonEmptyText | None = Field(alias="motifDetail")
    department: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2)]
    target_start_date: NonEmptyText | None = Field(alias="targetStartDate")


class FinalPosition(StrictModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3)]
    headcount: int = Field(ge=1, le=200)
    locations: list[FinalSkillText] = Field(min_length=1)
    location_distribution: dict[DistributionKey, DistributionCount] | None = Field(alias="locationDistribution")
    work_mode: Literal["onsite", "hybrid", "remote"] = Field(alias="workMode")
    contract_type: NonEmptyText | None = Field(alias="contractType")


class SkillBuckets(StrictModel):
    required: list[FinalSkillText] = Field(min_length=1)
    desirable: list[FinalSkillText] = Field(default_factory=list)
    acquirable: list[FinalSkillText]


class FinalProfile(StrictModel):
    experience_min_years: ExperienceYears | None = Field(alias="experienceMinYears")
    experience_flexible: bool | None = Field(alias="experienceFlexible")
    experience_level_label: NonEmptyText | None = Field(alias="experienceLevelLabel")
    education: NonEmptyText | None
    tools: list[FinalSkillText]
    languages: list[FinalSkillText]


class AdditionalInfo(StrictModel):
    notes: str | None


class FinalRecruitmentSheet(StrictModel):
    request_id: UUID = Field(alias="requestId")
    version: int = Field(ge=1)
    status: Literal["ready_for_drh"]
    created_at: datetime = Field(alias="createdAt")
    confirmed_at: datetime = Field(alias="confirmedAt")
    created_by: NonEmptyText = Field(alias="createdBy")
    context: FinalContext
    position: FinalPosition
    missions: list[FinalMissionText] = Field(min_length=1)
    skills: SkillBuckets
    profile: FinalProfile
    additional_info: AdditionalInfo = Field(alias="additionalInfo")
    conditional_answers: ConditionalFieldDecisions = Field(default_factory=ConditionalFieldDecisions, alias="conditionalAnswers")
    clarifications_log: list[ClarificationEntry] = Field(default_factory=list, alias="clarificationsLog")

    @model_validator(mode="after")
    def validate_business_rules(self) -> FinalRecruitmentSheet:
        from .schema import conditional_field_requirements

        errors = conditional_field_requirements(self)
        if errors:
            raise ValueError("; ".join(errors))
        return self


class ExtractionPatch(RecruitmentDraft):
    """Typed structured output patch preserving unset fields and coercing LLM list quirks."""

    model_config = ConfigDict(extra="ignore", populate_by_name=True)

    @model_validator(mode="before")
    @classmethod
    def coerce_list_items(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data
        out = dict(data)
        list_keys = (
            "missions", "tools", "languages", "locations",
            "requiredSkills", "required_skills",
            "desirableSkills", "desirable_skills",
            "acquirableSkills", "acquirable_skills",
            "unclearSkills", "unclear_skills",
        )
        for key in list_keys:
            if key not in out or out[key] is None:
                continue
            raw = out[key]
            items = list(raw) if isinstance(raw, (list, tuple, set)) else [raw]
            coerced: list[str] = []
            for item in items:
                if isinstance(item, str):
                    if item.strip():
                        coerced.append(item.strip())
                elif isinstance(item, dict):
                    lang = item.get("language") or item.get("langue") or item.get("name") or item.get("label") or item.get("title")
                    level = item.get("level") or item.get("niveau")
                    if lang and level:
                        coerced.append(f"{str(lang).strip()} ({str(level).strip()})")
                    elif lang:
                        coerced.append(str(lang).strip())
                    else:
                        parts = [str(v).strip() for v in item.values() if v is not None and str(v).strip()]
                        if parts:
                            coerced.append(" - ".join(parts))
                elif item is not None and str(item).strip():
                    coerced.append(str(item).strip())
            out[key] = coerced
        return out

    def get(self, key: str, default: Any = None) -> Any:
        return self.model_dump(by_alias=True, exclude_unset=True, exclude_none=True).get(key, default)

    def __getitem__(self, key: str) -> Any:
        return self.model_dump(by_alias=True, exclude_unset=True, exclude_none=True)[key]

    def __contains__(self, key: object) -> bool:
        return key in self.model_dump(by_alias=True, exclude_unset=True, exclude_none=True)


class ExtractionResult(StrictModel):
    intent: ManagerIntent = "provide_info"
    patch: ExtractionPatch = Field(default_factory=ExtractionPatch)
    confirmed_explicitly: bool = Field(default=False, alias="confirmedExplicitly")
    resolved_contradiction: bool | None = Field(default=None, alias="resolvedContradiction")
    misclassified_skill_notes: list[str] | None = Field(default=None, alias="misclassifiedSkillNotes")
    direct_answer: str | None = Field(default=None, alias="directAnswer")


class ClarificationPromptInput(StrictModel):
    draft: RecruitmentDraft
    validation: ValidationReport
    last_user_message: str = Field(alias="lastUserMessage")
    last_assistant_question: str | None = Field(alias="lastAssistantQuestion")
    asked_questions: list[str] = Field(alias="askedQuestions")
    clarifications_log: list[ClarificationEntry] = Field(alias="clarificationsLog")


class TurnUsage(StrictModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    model_calls: int = 0
    wall_seconds: float = 0.0


class LLMProviderError(RuntimeError):
    def __init__(self, message: str, *, code: str = "LLM_ERROR", retryable: bool = False, cause: Exception | None = None):
        super().__init__(message)
        self.code = code
        self.retryable = retryable
        self.__cause__ = cause


class Provider(Protocol):
    name: str

    async def extract_requirements(
        self, *, user_message: str, current_draft: RecruitmentDraft,
        last_assistant_question: str | None, current_step: WorkflowStep
    ) -> ExtractionResult: ...

    async def generate_clarification_question(self, input: ClarificationPromptInput) -> str: ...

