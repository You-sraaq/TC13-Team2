"""Repository protocols so SQLite can be swapped for PostgreSQL without touching service/workflow."""

from __future__ import annotations

from typing import Any, Protocol

from .repositories.message_repository import ConversationMessageRecord
from .repositories.request_repository import RecruitmentRequestRecord, RecruitmentVersionRecord
from ..agent.models import ClarificationEntry, FinalRecruitmentSheet, RecruitmentDraft, RequestStatus


class RequestStore(Protocol):
    def create(
        self,
        *,
        owner_id: str,
        owner_role: str,
        draft: RecruitmentDraft,
        request_id: str,
    ) -> RecruitmentRequestRecord: ...

    def find_by_id(self, request_id: str) -> RecruitmentRequestRecord | None: ...

    def update_state(
        self,
        *,
        request_id: str,
        status: RequestStatus,
        current_step: str,
        draft: RecruitmentDraft,
        final_sheet: FinalRecruitmentSheet | None,
        missing_fields: list[str],
        ambiguities: list[dict[str, Any]],
        inconsistencies: list[dict[str, Any]],
        clarifications_log: list[ClarificationEntry],
        changed_by: str,
        event_type: str,
        change_summary: str,
        confirmed_at: str | None = None,
        confirmed_explicitly: bool = False,
    ) -> RecruitmentRequestRecord: ...

    def get_versions(self, request_id: str) -> list[RecruitmentVersionRecord]: ...

    def list_ready_for_drh(
        self, limit: int = 50, offset: int = 0
    ) -> tuple[list[FinalRecruitmentSheet], int]: ...


class MessageStore(Protocol):
    def append(
        self,
        *,
        request_id: str,
        role: str,
        content: str,
        step: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> ConversationMessageRecord: ...

    def list_by_request(self, request_id: str) -> list[ConversationMessageRecord]: ...
