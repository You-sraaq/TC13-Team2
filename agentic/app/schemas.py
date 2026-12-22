from typing import Literal
from pydantic import BaseModel, Field


UserRole = Literal[
    "internal_recruiter",
    "internal_evaluator",
    "operational_assessor",
    "hr_director",
    "manager",
]

DocType = Literal["cv", "cover_letter", "jd", "rubric", "pv"]

SectionType = Literal[
    "work_experience",
    "project",
    "certification_or_course",
    "education",
    "skills_list",
    "summary",
    "other",
]

MatchTier = Literal[
    "strong_direct",
    "adjacent_or_partial",
    "training_only",
    "insufficient_evidence",
]


class CallerScope(BaseModel):
    """Server-verified RBAC scope derived from JWT / Backend scope endpoint."""

    user_id: str
    role: UserRole
    allowed_job_posting_ids: list[str] | None = Field(
        default=None,
        description="None means unrestricted across active jobs (e.g. HR/Recruiter); list restricts to those jobs.",
    )
    allowed_application_ids: list[str] | None = Field(
        default=None,
        description="Restricts access to specific applications (critical for operational assessors).",
    )
    allowed_doc_types: list[DocType] = Field(
        default_factory=lambda: ["cv", "cover_letter", "jd", "rubric", "pv"]
    )
    pinned_jd_version_id: str | None = Field(
        default=None,
        description="Optional pinned JD version to prevent mid-process JD drift.",
    )


class IngestDocumentRequest(BaseModel):
    """Payload for POST /ingest/document (webhook from Backend or local CLI)."""

    document_id: str
    doc_type: DocType = "cv"
    job_posting_id: str
    jd_version_id: str
    application_id: str | None = None
    candidate_name: str | None = None
    file_path: str
    is_archived: bool = False


class IngestDocumentResponse(BaseModel):
    document_id: str
    chunks_indexed: int
    parser_used: str
    skipped: bool = False


class Citation(BaseModel):
    chunk_id: str
    document_id: str
    application_id: str | None = None
    candidate_name: str | None = None
    section_type: SectionType
    page_number: int
    exact_quote: str = Field(
        description="Verbatim substring copied directly from the cited chunk."
    )


class RagUsage(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    wall_seconds: float = 0.0
    cache_hit: bool = False
    model_calls: int = 0


class RagAnswer(BaseModel):
    """Structured, citation-verified answer returned by the RAG agent."""

    answer: str
    match_tier: MatchTier
    reasoning: str
    citations: list[Citation] = Field(default_factory=list)
    unverified_quotes_dropped: int = 0
    usage: RagUsage | None = None


class RagQueryRequest(BaseModel):
    query: str = Field(min_length=2)
    job_posting_id: str | None = None
    jd_version_id: str | None = None
    application_id: str | None = None
    section_types: list[SectionType] | None = None
    top_k: int = Field(default=8, ge=1, le=20)
    min_rerank_score: float = Field(default=0.0005, ge=0.0, le=1.0)


FilterVerdict = Literal["KEEP", "REJECT"]
FilterStage = Literal["FIELD", "SPECIALTY"]
SkillRequirementType = Literal["essential", "trainable"]


class FilterSkillRequirement(BaseModel):
    """Role skill criterion for Stage 2 SPECIALTY evaluation."""

    name: str = Field(min_length=1, max_length=120)
    requirement_type: SkillRequirementType = "essential"
    description: str | None = Field(default=None, max_length=400)


class FilterRequest(BaseModel):
    """Payload for POST /rag/filter (2-stage FIELD -> SPECIALTY CV pre-filtering)."""

    offer_id: str = Field(min_length=1, max_length=128)
    jd_version_id: str | None = None
    field_description: str = Field(min_length=2, max_length=1000)
    required_skills: list[FilterSkillRequirement] = Field(min_length=1, max_length=30)
    application_ids: list[str] | None = Field(
        default=None,
        description="Optional subset of application IDs to evaluate; None evaluates all non-archived CVs for offer_id.",
    )
    min_field_score: int = Field(default=50, ge=0, le=100)
    min_specialty_score: int = Field(default=60, ge=0, le=100)
    field_cpu_cutoff: float = Field(
        default=0.20,
        ge=0.0,
        le=1.0,
        description="Normalized cosine similarity cutoff below which an off-field CV is deterministically rejected at 0 LLM tokens.",
    )
    async_mode: bool | None = Field(
        default=None,
        description="None auto-switches to async job mode when > 25 uncached CVs are queued.",
    )
    sync_to_backend: bool = False
    max_calls: int = Field(default=200, ge=1, le=2000)
    max_tokens: int = Field(default=300000, ge=1000, le=5000000)


class FilterQuote(BaseModel):
    """Verbatim evidence quote matching Backend PreselectionSuggestionQuote."""

    page: int | None = Field(default=None, ge=1)
    quote: str = Field(min_length=1, max_length=1000)


class BackendPreselectionSuggestion(BaseModel):
    """Single candidate advisory verdict matching Backend POST /api/offers/:offerId/suggestions."""

    applicationId: str
    verdict: FilterVerdict
    score: int = Field(ge=0, le=100)
    reasons: str = Field(min_length=1, max_length=3000)
    quotes: list[FilterQuote] = Field(default_factory=list, max_length=20)


class BackendSyncResult(BaseModel):
    attempted: bool = False
    batches_sent: int = 0
    total_synced: int = 0
    errors: list[str] = Field(default_factory=list)


class StageFilterSummary(BaseModel):
    stage: FilterStage
    evaluated_count: int
    kept_count: int
    rejected_count: int
    cache_hits: int = 0
    cpu_rejected_count: int = 0
    suggestions: list[BackendPreselectionSuggestion] = Field(default_factory=list)
    backend_sync: BackendSyncResult | None = None


class FilterResponse(BaseModel):
    """Complete 2-stage post-RAG filtering response."""

    offer_id: str
    jd_version_id: str | None = None
    total_candidates: int
    field_stage: StageFilterSummary
    specialty_stage: StageFilterSummary
    usage: RagUsage
    budget_exhausted: bool = False


class FilterJobStatusResponse(BaseModel):
    """Async background job status for large 400+ CV batches."""

    job_id: str
    status: Literal["queued", "running", "completed", "failed"]
    offer_id: str
    total_candidates: int = 0
    processed_candidates: int = 0
    result: FilterResponse | None = None
    error: str | None = None

