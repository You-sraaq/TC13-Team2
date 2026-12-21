"""LangGraph StateGraph orchestrating COLLECT → CHECK → CLARIFY/REVIEW/CONFIRM → FINALIZE."""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, TypedDict

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph

from .models import (
    ClarificationEntry,
    ClarificationPromptInput,
    ExtractionResult,
    FinalRecruitmentSheet,
    Provider,
    RecruitmentDraft,
    RequestStatus,
    TurnUsage,
    ValidationReport,
    WorkflowStep,
)
from .validators import (
    build_deterministic_question,
    build_final_recruitment_sheet,
    format_review_summary,
    merge_draft,
    validate_draft,
)


@dataclass(frozen=True)
class TurnResult:
    status: RequestStatus
    current_step: WorkflowStep
    draft: RecruitmentDraft
    validation: ValidationReport
    reply: str
    clarifications_log: list[ClarificationEntry]
    final_sheet: FinalRecruitmentSheet | None = None
    confirmed_at: str | None = None
    used_fallback_question: bool = False
    draft_changed: bool = False
    usage: TurnUsage = field(default_factory=TurnUsage)


class ManagerGraphState(TypedDict, total=False):
    request_id: str
    owner_id: str
    created_at: str
    version: int
    previous_status: RequestStatus
    previous_step: WorkflowStep
    draft: RecruitmentDraft
    user_message: str
    last_assistant_question: str | None
    asked_questions: list[str]
    clarifications_log: list[ClarificationEntry]

    extraction: ExtractionResult
    has_patch: bool
    can_confirm: bool
    validation: ValidationReport
    status: RequestStatus
    current_step: WorkflowStep
    reply: str
    final_sheet: FinalRecruitmentSheet | None
    confirmed_at: str | None
    used_fallback_question: bool


def _has_meaningful_value(val: Any) -> bool:
    if val is None:
        return False
    if isinstance(val, (list, dict, str)):
        return len(val) > 0
    return True


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


class ManagerRequirementsWorkflow:
    """Runs COLLECT → CHECK → CLARIFY/REVIEW/CONFIRM → FINALIZE as a compiled LangGraph StateGraph."""

    def __init__(self, provider: Provider, checkpointer: Any | None = None) -> None:
        self.provider = provider
        self.checkpointer = checkpointer or MemorySaver()
        self.graph = self._build_graph()

    def _build_graph(self):
        builder = StateGraph(ManagerGraphState)
        builder.add_node("COLLECT", self._collect_node)
        builder.add_node("CHECK", self._check_node)
        builder.add_node("CLARIFY", self._clarify_node)
        builder.add_node("REVIEW", self._review_node)
        builder.add_node("CONFIRM", self._confirm_node)
        builder.add_node("FINALIZE", self._finalize_node)

        builder.add_edge(START, "COLLECT")
        builder.add_edge("COLLECT", "CHECK")
        builder.add_conditional_edges(
            "CHECK",
            self._route_after_check,
            {"confirm": "CONFIRM", "review": "REVIEW", "clarify": "CLARIFY"},
        )
        builder.add_edge("CONFIRM", "FINALIZE")
        builder.add_edge("FINALIZE", END)
        builder.add_edge("REVIEW", END)
        builder.add_edge("CLARIFY", END)
        return builder.compile(checkpointer=self.checkpointer)

    async def _collect_node(self, state: ManagerGraphState) -> dict[str, Any]:
        draft = state["draft"]
        user_message = state["user_message"]
        last_q = state.get("last_assistant_question")

        extraction = await self.provider.extract_requirements(
            user_message=user_message,
            current_draft=draft,
            last_assistant_question=last_q,
            current_step=state["previous_step"],
        )
        raw_patch = extraction.patch.model_dump(by_alias=True, exclude_unset=True)
        patch = (
            raw_patch
            if extraction.intent == "modify"
            else {k: v for k, v in raw_patch.items() if _has_meaningful_value(v)}
        )
        has_patch = any(_has_meaningful_value(value) for value in patch.values()) or (
            extraction.intent == "modify" and bool(patch)
        )
        merged = (
            merge_draft(draft, patch, "replace" if extraction.intent == "modify" else "append")
            if has_patch
            else draft
        )
        draft_actually_changed = merged.to_dict() != draft.to_dict()
        new_log = list(state.get("clarifications_log", []))
        if last_q and user_message.strip() and extraction.intent != "ask_question":
            before = validate_draft(draft)
            new_log.append(
                ClarificationEntry(
                    field=before.next_priority_field or "general",
                    question=last_q,
                    answer=user_message.strip(),
                    answeredAt=_now(),
                )
            )
        return {
            "extraction": extraction,
            "has_patch": draft_actually_changed,
            "draft": merged,
            "clarifications_log": new_log,
        }

    def _check_node(self, state: ManagerGraphState) -> dict[str, Any]:
        extraction = state["extraction"]
        has_patch = state["has_patch"]
        validation = validate_draft(state["draft"])
        can_confirm = (
            state["previous_step"] == "REVIEW"
            and state["previous_status"] == "review"
            and extraction.confirmed_explicitly is True
            and not has_patch
        )
        return {"validation": validation, "can_confirm": can_confirm}

    @staticmethod
    def _route_after_check(state: ManagerGraphState) -> str:
        validation = state["validation"]
        extraction = state["extraction"]
        if state["can_confirm"] and validation.is_complete:
            return "confirm"
        if validation.is_complete and extraction.intent != "reject_or_reopen":
            return "review"
        return "clarify"

    def _confirm_node(self, state: ManagerGraphState) -> dict[str, Any]:
        confirmed_at = _now()
        final = build_final_recruitment_sheet(
            request_id=state["request_id"],
            version=state["version"] + 1,
            created_at=state["created_at"],
            confirmed_at=confirmed_at,
            created_by=state["owner_id"],
            draft=state["draft"],
            clarifications_log=state["clarifications_log"],
        )
        return {
            "confirmed_at": confirmed_at,
            "final_sheet": final,
            "status": "ready_for_drh",
            "current_step": "FINALIZE",
        }

    def _finalize_node(self, state: ManagerGraphState) -> dict[str, Any]:
        final = state["final_sheet"]
        assert final is not None
        reply = (
            f'Parfait, votre fiche de recrutement pour "{final.position.title}" '
            f"(version {final.version}) est confirmée et enregistrée avec le statut **ready_for_drh**.\n\n"
            "Elle est maintenant prête à être examinée par la DRH, qui reste seule décisionnaire pour autoriser ou refuser le lancement du recrutement."
        )
        return {"reply": reply, "used_fallback_question": False}

    def _review_node(self, state: ManagerGraphState) -> dict[str, Any]:
        return {
            "status": "review",
            "current_step": "REVIEW",
            "reply": format_review_summary(state["draft"], state["validation"]),
            "final_sheet": None,
            "confirmed_at": None,
            "used_fallback_question": False,
        }

    async def _clarify_node(self, state: ManagerGraphState) -> dict[str, Any]:
        extraction = state["extraction"]
        validation = state["validation"]
        merged = state["draft"]
        new_log = state["clarifications_log"]

        if extraction.intent == "ask_question" and extraction.direct_answer:
            followup = (
                "Souhaitez-vous reprendre la validation de votre fiche récapitulative ?"
                if validation.is_complete
                else build_deterministic_question(validation, merged)
            )
            return {
                "status": "in_progress",
                "current_step": "CLARIFY",
                "reply": f"{extraction.direct_answer}\n\n{followup}",
                "final_sheet": None,
                "confirmed_at": None,
                "used_fallback_question": False,
            }

        if extraction.intent == "reject_or_reopen" and validation.is_complete:
            question = (
                "D’accord, je ne transmets rien à la DRH pour le moment. "
                "Quel élément de la fiche souhaitez-vous modifier ou préciser ?"
            )
            return {
                "status": "in_progress",
                "current_step": "CLARIFY",
                "reply": question,
                "final_sheet": None,
                "confirmed_at": None,
                "used_fallback_question": False,
            }

        used_fallback = False
        try:
            question = await self.provider.generate_clarification_question(
                ClarificationPromptInput(
                    draft=merged,
                    validation=validation,
                    lastUserMessage=state["user_message"],
                    lastAssistantQuestion=state.get("last_assistant_question"),
                    askedQuestions=state.get("asked_questions", []),
                    clarificationsLog=new_log,
                )
            )
        except Exception:
            question = build_deterministic_question(validation, merged)
            used_fallback = True

        return {
            "status": "in_progress",
            "current_step": "CLARIFY",
            "reply": question,
            "final_sheet": None,
            "confirmed_at": None,
            "used_fallback_question": used_fallback,
        }

    async def process_turn(
        self,
        *,
        request_id: str,
        owner_id: str,
        created_at: str,
        version: int,
        previous_status: RequestStatus,
        previous_step: WorkflowStep,
        draft: RecruitmentDraft,
        user_message: str,
        last_assistant_question: str | None,
        asked_questions: list[str],
        clarifications_log: list[ClarificationEntry],
    ) -> TurnResult:
        pop_usage = getattr(self.provider, "pop_usage", None)
        if callable(pop_usage):
            pop_usage()
        t0 = time.perf_counter()
        out = await self.graph.ainvoke(
            {
                "request_id": request_id,
                "owner_id": owner_id,
                "created_at": created_at,
                "version": version,
                "previous_status": previous_status,
                "previous_step": previous_step,
                "draft": draft,
                "user_message": user_message,
                "last_assistant_question": last_assistant_question,
                "asked_questions": asked_questions,
                "clarifications_log": clarifications_log,
            },
            config={"configurable": {"thread_id": f"{request_id}:v{version}"}},
        )
        wall = round(time.perf_counter() - t0, 4)
        raw_usage = pop_usage() if callable(pop_usage) else {}
        usage = TurnUsage(
            prompt_tokens=int(raw_usage.get("prompt_tokens", 0)),
            completion_tokens=int(raw_usage.get("completion_tokens", 0)),
            total_tokens=int(raw_usage.get("total_tokens", 0)),
            model_calls=int(raw_usage.get("model_calls", 0)),
            wall_seconds=wall,
        )
        return TurnResult(
            status=out["status"],
            current_step=out["current_step"],
            draft=out["draft"],
            validation=out["validation"],
            reply=out["reply"],
            clarifications_log=out["clarifications_log"],
            final_sheet=out.get("final_sheet"),
            confirmed_at=out.get("confirmed_at"),
            used_fallback_question=out.get("used_fallback_question", False),
            draft_changed=out.get("has_patch", False),
            usage=usage,
        )


__all__ = ["ManagerGraphState", "ManagerRequirementsWorkflow", "TurnResult"]
