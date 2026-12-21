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
