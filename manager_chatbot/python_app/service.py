"""Reusable application service; the CLI is only one consumer of this class."""

from __future__ import annotations

from dataclasses import dataclass, field
import logging
from typing import Any, Literal
from uuid import uuid4

from .agent.models import ClarificationEntry, FinalRecruitmentSheet, Provider, RecruitmentDraft, RequestStatus, TurnUsage
from .agent.validators import build_deterministic_question, build_final_recruitment_sheet, format_review_summary, merge_draft, validate_draft
from .agent.workflow import ManagerRequirementsWorkflow
from .database.database import utc_now
from .database.repositories.message_repository import ConversationMessageRecord, MessageRepository
from .database.repositories.request_repository import RecruitmentRequestRecord, RecruitmentVersionRecord, RequestRepository


class AgentDomainError(RuntimeError):
    def __init__(self, code: str, status_code: int, message: str, details: Any = None) -> None:
        super().__init__(message)
        self.code = code
        self.status_code = status_code
        self.details = details


@dataclass(frozen=True)
class AuthUser:
    id: str
    role: Literal["manager", "drh", "hr_director", "admin"] = "manager"
    department: str | None = None


def normalize_role(role: str) -> str:
    return "drh" if role == "hr_director" else role


def can_read_request(user: AuthUser, owner_id: str, status: str) -> bool:
    role = normalize_role(user.role)
    return role == "admin" or user.id == owner_id or (role == "drh" and status == "ready_for_drh")


def can_mutate_request(user: AuthUser, owner_id: str) -> bool:
    role = normalize_role(user.role)
    return role == "admin" or (role == "manager" and user.id == owner_id)


def can_list_ready_for_drh(user: AuthUser) -> bool:
    return normalize_role(user.role) in {"drh", "admin"}


logger = logging.getLogger("doxa.manager_chatbot")


@dataclass(frozen=True)
class AgentTurnOutput:
    request: RecruitmentRequestRecord
    reply: str
    validation: Any
    used_fallback_question: bool = False
    usage: TurnUsage = field(default_factory=TurnUsage)


class ManagerRequirementsService:
    def __init__(
        self,
        *,
        provider: Provider,
        requests: RequestRepository,
        messages: MessageRepository,
        max_turns_per_request: int = 20,
        max_tokens_per_request: int = 40000,
        checkpointer: Any | None = None,
    ) -> None:
        self.provider = provider
        self.requests = requests
        self.messages = messages
        self.max_turns_per_request = max_turns_per_request
        self.max_tokens_per_request = max_tokens_per_request
        self.workflow = ManagerRequirementsWorkflow(provider, checkpointer=checkpointer)

    @property
    def provider_name(self) -> str:
        return self.provider.name

    async def create_session(
        self, *, owner_id: str, owner_role: str = "manager", department: str | None = None,
        initial_message: str | None = None
    ) -> AgentTurnOutput:
        if owner_role not in {"manager", "admin"}:
            raise AgentDomainError("FORBIDDEN", 403, "Only managers (or admins) can initiate a recruitment request.")
        initial = RecruitmentDraft(department=department) if department else RecruitmentDraft()
        request = self.requests.create(owner_id=owner_id, owner_role=owner_role, draft=initial, request_id=str(uuid4()))
        if initial_message and initial_message.strip():
            return await self.send_message(request_id=request.id, actor_id=owner_id, message=initial_message)
        report = validate_draft(initial)
        reply = "Bonjour, je suis l’assistant DOXA chargé de vous aider à formuler votre besoin de recrutement avant son envoi à la DRH. " + build_deterministic_question(report, initial)
        updated = self.requests.update_state(
            request_id=request.id, status="in_progress", current_step="CLARIFY", draft=initial,
            final_sheet=None, missing_fields=report.missing_fields,
            ambiguities=[item.model_dump(by_alias=True) for item in report.ambiguities],
            inconsistencies=[item.model_dump(by_alias=True) for item in report.inconsistencies],
            clarifications_log=[], changed_by=owner_id, event_type="updated", change_summary="Session initialized with welcome prompt",
        )
        self.messages.append(request_id=request.id, role="assistant", content=reply, step="CLARIFY")
        return AgentTurnOutput(updated, reply, report)

    async def send_message(self, *, request_id: str, actor_id: str, message: str) -> AgentTurnOutput:
        existing = self.requests.find_by_id(request_id)
        if existing is None:
            raise AgentDomainError("NOT_FOUND", 404, "Recruitment request not found.")
        if actor_id != existing.owner_id:
            raise AgentDomainError("FORBIDDEN", 403, "You are not allowed to modify this recruitment request.")
        if existing.status == "ready_for_drh":
            raise AgentDomainError("ALREADY_CONFIRMED", 409, "This recruitment request has already been confirmed and locked for DRH review.")
        history = self.messages.list_by_request(request_id)
        manager_turns = sum(1 for item in history if item.role == "manager")
        used_tokens = sum(
            int((item.metadata or {}).get("usage", {}).get("total_tokens", 0))
            for item in history
            if item.role == "assistant"
        )
        if manager_turns >= self.max_turns_per_request or used_tokens >= self.max_tokens_per_request:
            raise AgentDomainError(
                "BUDGET_EXCEEDED",
                429,
                f"Session budget reached (turns={manager_turns}/{self.max_turns_per_request}, "
                f"tokens={used_tokens}/{self.max_tokens_per_request}). Use PATCH to edit or start a new request.",
            )
        last_assistant = next((item for item in reversed(history) if item.role == "assistant"), None)
        asked_questions = [item.content for item in history if item.role == "assistant"]
        result = await self.workflow.process_turn(
            request_id=existing.id, owner_id=existing.owner_id, created_at=existing.created_at,
            version=existing.current_version, previous_status=existing.status, previous_step=existing.current_step,
            draft=existing.draft, user_message=message, last_assistant_question=last_assistant.content if last_assistant else None,
            asked_questions=asked_questions, clarifications_log=existing.clarifications_log,
        )
        # Do not write the manager message before provider extraction succeeds.
        self.messages.append(request_id=request_id, role="manager", content=message, step=existing.current_step)
        event = "confirmed" if result.status == "ready_for_drh" else "modified_before_confirm" if existing.current_step == "REVIEW" and result.draft_changed else "updated"
        updated = self.requests.update_state(
            request_id=request_id, status=result.status, current_step=result.current_step,
            draft=result.draft, final_sheet=result.final_sheet, missing_fields=result.validation.missing_fields,
            ambiguities=[item.model_dump(by_alias=True) for item in result.validation.ambiguities],
            inconsistencies=[item.model_dump(by_alias=True) for item in result.validation.inconsistencies],
            clarifications_log=result.clarifications_log, changed_by=actor_id, event_type=event,
            change_summary="Manager explicitly confirmed the recruitment sheet" if event == "confirmed" else f"Processed manager message at step {result.current_step}",
            confirmed_at=result.confirmed_at,
            confirmed_explicitly=result.status == "ready_for_drh",
        )
        msg_meta: dict[str, Any] = {"usage": result.usage.model_dump()}
        if result.used_fallback_question:
            msg_meta["usedFallbackQuestion"] = True
        self.messages.append(
            request_id=request_id, role="assistant", content=result.reply, step=result.current_step,
            metadata=msg_meta,
        )
        logger.info(
            "manager_turn request_id=%s step=%s calls=%d total_tokens=%d wall=%.2fs",
            request_id,
            result.current_step,
            result.usage.model_calls,
            result.usage.total_tokens,
            result.usage.wall_seconds,
        )
        return AgentTurnOutput(updated, result.reply, result.validation, result.used_fallback_question, result.usage)

    async def modify_before_confirm(
        self, *, request_id: str, actor_id: str, updates: dict[str, Any], summary: str | None = None
    ) -> AgentTurnOutput:
        existing = self.requests.find_by_id(request_id)
        if existing is None:
            raise AgentDomainError("NOT_FOUND", 404, "Recruitment request not found.")
        if actor_id != existing.owner_id:
            raise AgentDomainError("FORBIDDEN", 403, "You are not allowed to modify this recruitment request.")
        if existing.status == "ready_for_drh":
            raise AgentDomainError("ALREADY_CONFIRMED", 409, "Cannot modify a recruitment request after it has been confirmed for DRH review.")
        draft = merge_draft(existing.draft, updates, "replace")
        report = validate_draft(draft)
        ready_for_review = report.is_complete
        status: RequestStatus = "review" if ready_for_review else "in_progress"
        step = "REVIEW" if ready_for_review else "CLARIFY"
        reply = format_review_summary(draft, report) if ready_for_review else build_deterministic_question(report, draft)
        updated = self.requests.update_state(
            request_id=request_id, status=status, current_step=step, draft=draft, final_sheet=None,
            missing_fields=report.missing_fields, ambiguities=[i.model_dump(by_alias=True) for i in report.ambiguities],
            inconsistencies=[i.model_dump(by_alias=True) for i in report.inconsistencies],
            clarifications_log=existing.clarifications_log, changed_by=actor_id, event_type="modified_before_confirm",
            change_summary=summary or "Manual edit applied before confirmation",
        )
        self.messages.append(request_id=request_id, role="system", content=summary or "Fiche modifiée par le manager avant confirmation.", step=step, metadata={"updatedFields": list(updates)})
        self.messages.append(request_id=request_id, role="assistant", content=reply, step=step)
        return AgentTurnOutput(updated, reply, report)

    async def confirm_sheet(self, *, request_id: str, actor_id: str, comment: str | None = None) -> tuple[RecruitmentRequestRecord, FinalRecruitmentSheet]:
        existing = self.requests.find_by_id(request_id)
        if existing is None:
            raise AgentDomainError("NOT_FOUND", 404, "Recruitment request not found.")
        if actor_id != existing.owner_id:
            raise AgentDomainError("FORBIDDEN", 403, "You are not allowed to confirm this recruitment request.")
        if existing.status == "ready_for_drh":
            raise AgentDomainError("ALREADY_CONFIRMED", 409, "Recruitment request is already confirmed.")
        report = validate_draft(existing.draft)
        if not report.is_complete:
            raise AgentDomainError("INCOMPLETE_REQUIREMENTS", 422, "Cannot confirm recruitment sheet: required fields are missing or blocking issues remain. Status remains in_progress.", report)
        if existing.status != "review" or existing.current_step != "REVIEW":
            raise AgentDomainError("CONFLICT", 409, "The complete recruitment sheet must be presented for manager review (status=review) before explicit confirmation.")
        confirmed_at = utc_now()
        candidate = build_final_recruitment_sheet(
            request_id=existing.id, version=existing.current_version + 1, created_at=existing.created_at,
            confirmed_at=confirmed_at, created_by=existing.owner_id, draft=existing.draft,
            clarifications_log=existing.clarifications_log,
        )
        updated = self.requests.update_state(
            request_id=request_id, status="ready_for_drh", current_step="FINALIZE", draft=existing.draft,
            final_sheet=candidate, missing_fields=[], ambiguities=[],
            inconsistencies=[i.model_dump(by_alias=True) for i in report.inconsistencies],
            clarifications_log=existing.clarifications_log, changed_by=actor_id, event_type="confirmed",
            change_summary=comment or "Explicit manager confirmation", confirmed_at=confirmed_at,
            confirmed_explicitly=True,
        )
        if updated.final_sheet is None:
            raise RuntimeError("Confirmation did not persist a final recruitment sheet.")
        self.messages.append(request_id=request_id, role="system", content=f"Fiche confirmée explicitement par le manager (statut: ready_for_drh, v{updated.current_version}).", step="FINALIZE", metadata={"comment": comment} if comment else None)
        return updated, updated.final_sheet

    def get_request(self, request_id: str, user: AuthUser | None = None) -> RecruitmentRequestRecord | None:
        record = self.requests.find_by_id(request_id)
        if record and user and not can_read_request(user, record.owner_id, record.status):
            raise AgentDomainError("FORBIDDEN", 403, "You are not allowed to view this recruitment request.")
        return record

    def get_messages(self, request_id: str, user: AuthUser | None = None) -> list[ConversationMessageRecord]:
        record = self.get_request(request_id, user)
        return self.messages.list_by_request(record.id) if record else []

    def get_versions(self, request_id: str) -> list[RecruitmentVersionRecord]:
        return self.requests.get_versions(request_id)

    def list_ready_for_drh(self, limit: int = 50, offset: int = 0, user: AuthUser | None = None) -> tuple[list[FinalRecruitmentSheet], int]:
        if user and not can_list_ready_for_drh(user):
            raise AgentDomainError("FORBIDDEN", 403, "Only DRH or admin users can list requests ready for DRH review.")
        return self.requests.list_ready_for_drh(limit, offset)

