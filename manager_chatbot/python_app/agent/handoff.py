"""Pure schema mapper translating Stage 1-2 FinalRecruitmentSheet to Stage 3/6 RAG contracts."""

from __future__ import annotations

from typing import Any

from .models import FinalRecruitmentSheet


def to_rag_jd_payload(
    sheet: FinalRecruitmentSheet,
    *,
    job_posting_id: str | None = None,
) -> dict[str, Any]:
    """Map a confirmed FinalRecruitmentSheet into Doxa's Stage 3/6 RAG & Screening contract.

    Does not call the RAG service; emits an integration-ready dictionary:
    - required -> essential_skills
    - acquirable -> trainable_skills
    - version -> jd_version_id (jd-v{version})
    """
    posting_id = job_posting_id or f"job-{sheet.request_id}"
    jd_version_id = f"jd-v{sheet.version}"

    lines = [
        f"Title: {sheet.position.title}",
        f"Department: {sheet.context.department}",
        f"Motif: {sheet.context.motif}",
        f"Headcount: {sheet.position.headcount}",
        f"Locations: {', '.join(sheet.position.locations)}",
        f"Work mode: {sheet.position.work_mode}",
        "Missions:",
        *[f"- {m}" for m in sheet.missions],
        f"Essential skills: {', '.join(sheet.skills.required)}",
        f"Trainable skills: {', '.join(sheet.skills.acquirable) or 'None'}",
        f"Desirable skills: {', '.join(sheet.skills.desirable) or 'None'}",
    ]
    if sheet.profile.tools:
        lines.append(f"Tools: {', '.join(sheet.profile.tools)}")
    if sheet.profile.languages:
        lines.append(f"Languages: {', '.join(sheet.profile.languages)}")

    return {
        "document_id": f"doc-jd-{posting_id}-{jd_version_id}",
        "doc_type": "jd",
        "job_posting_id": posting_id,
        "jd_version_id": jd_version_id,
        "source_request_id": str(sheet.request_id),
        "essential_skills": list(sheet.skills.required),
        "trainable_skills": list(sheet.skills.acquirable),
        "desirable_skills": list(sheet.skills.desirable),
        "jd_text": "\n".join(lines),
    }
