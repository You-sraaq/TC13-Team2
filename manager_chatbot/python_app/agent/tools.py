"""Deterministic tool functions available to providers and future LangChain tools."""

from __future__ import annotations

import json
from typing import Any

from pydantic import ConfigDict, BaseModel, Field

from .models import RecruitmentDraft
from .validators import (
    build_deterministic_question,
    format_review_summary,
    merge_draft,
    validate_completeness,
    validate_draft,
    validate_quality,
)


def validate_completeness_tool(draft: dict[str, Any]) -> dict[str, Any]:
    return validate_completeness(RecruitmentDraft.model_validate(draft)).model_dump(by_alias=True)


def validate_quality_tool(draft: dict[str, Any]) -> dict[str, Any]:
    return validate_quality(RecruitmentDraft.model_validate(draft)).model_dump(by_alias=True)


def validate_and_suggest_next_tool(draft: dict[str, Any]) -> dict[str, Any]:
    parsed = RecruitmentDraft.model_validate(draft)
    report = validate_draft(parsed)
    return {
        "report": report.model_dump(by_alias=True),
        "nextPrompt": format_review_summary(parsed, report) if report.is_complete else build_deterministic_question(report, parsed),
    }


def apply_draft_patch_tool(current_draft: dict[str, Any], patch: dict[str, Any], mode: str = "append") -> dict[str, Any]:
    if mode not in {"append", "replace"}:
        raise ValueError("mode must be 'append' or 'replace'")
    return merge_draft(RecruitmentDraft.model_validate(current_draft), patch, mode).to_dict()


class DraftToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    draft: dict[str, Any]


class MergeToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    current_draft: dict[str, Any] = Field(alias="currentDraft")
    patch: dict[str, Any]
    mode: str = "append"


def create_python_tools() -> dict[str, Any]:
    """Expose deterministic functions when no model tool-calling is needed."""
    return {
        "validateCompletenessTool": validate_completeness_tool,
        "validateQualityTool": validate_quality_tool,
        "validateAndSuggestNextTool": validate_and_suggest_next_tool,
        "applyDraftPatchTool": apply_draft_patch_tool,
        "all": [validate_completeness_tool, validate_quality_tool, validate_and_suggest_next_tool, apply_draft_patch_tool],
    }


def create_manager_requirements_tools() -> dict[str, Any]:
    """Create LangChain StructuredTools over deterministic business functions."""
    try:
        from langchain_core.tools import StructuredTool
    except ImportError as exc:
        raise RuntimeError("LangChain tools require langchain-core from python_app/requirements.txt.") from exc
    py = create_python_tools()
    completeness = StructuredTool.from_function(
        func=lambda draft: json.dumps(validate_completeness_tool(draft), ensure_ascii=False),
        name="validate_completeness_level1",
        description="Vérifie les champs obligatoires et conditionnels actifs de façon déterministe.",
        args_schema=DraftToolInput,
    )
    quality = StructuredTool.from_function(
        func=lambda draft: json.dumps(validate_quality_tool(draft), ensure_ascii=False),
        name="validate_quality_level2",
        description="Vérifie précision, flou, classification des compétences et cohérence.",
        args_schema=DraftToolInput,
    )
    next_question = StructuredTool.from_function(
        func=lambda draft: json.dumps(validate_and_suggest_next_tool(draft), ensure_ascii=False),
        name="validate_and_suggest_next_question",
        description="Valide les deux niveaux et retourne une seule prochaine question ciblée.",
        args_schema=DraftToolInput,
    )
    apply_patch = StructuredTool.from_function(
        func=lambda current_draft, patch, mode="append": json.dumps(apply_draft_patch_tool(current_draft, patch, mode), ensure_ascii=False),
        name="apply_draft_patch",
        description="Fusionne seulement les informations données et évite les doublons de compétences.",
        args_schema=MergeToolInput,
    )
    return {
        "validateCompletenessTool": completeness,
        "validateQualityTool": quality,
        "validateAndSuggestNextTool": next_question,
        "applyDraftPatchTool": apply_patch,
        "all": [completeness, quality, next_question, apply_patch],
    }

