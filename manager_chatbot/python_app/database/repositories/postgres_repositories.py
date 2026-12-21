"""PostgreSQL repositories matching RequestStore and MessageStore protocols."""

from __future__ import annotations

import json
import uuid
from typing import Any, Literal

from ...agent.models import (
    ClarificationEntry,
    FinalRecruitmentSheet,
    RecruitmentDraft,
    RequestStatus,
    WorkflowStep,
)
from ...agent.schema import validate_final_recruitment_sheet
from ...agent.validators import validate_draft
from ..database import utc_now
from ..postgres import PostgresDatabase
from .message_repository import ConversationMessageRecord
from .request_repository import EventType, RecruitmentRequestRecord, RecruitmentVersionRecord


def _json_str(value: Any) -> str:
    if hasattr(value, "model_dump"):
        value = value.model_dump(mode="json", by_alias=True, exclude_none=False)
    elif isinstance(value, list):
        value = [
            item.model_dump(mode="json", by_alias=True) if hasattr(item, "model_dump") else item
            for item in value
        ]
    return json.dumps(value, ensure_ascii=False)


class PostgresRequestRepository:
    def __init__(self, db: PostgresDatabase) -> None:
        self.db = db

    def create(
        self,
        *,
        owner_id: str,
        owner_role: str,
        draft: RecruitmentDraft,
        request_id: str | None = None,
    ) -> RecruitmentRequestRecord:
        request_id = request_id or str(uuid.uuid4())
        now = utc_now()
        draft_json = _json_str(draft)
        with self.db.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO recruitment_requests (
                        id, owner_id, owner_role, status, current_step,
                        current_version, draft_json, created_at, updated_at
                    )
                    VALUES (%s, %s, %s, 'in_progress', 'COLLECT', 1, %s::jsonb, %s, %s)
                    """,
                    (request_id, owner_id, owner_role, draft_json, now, now),
                )
                cur.execute(
                    """
                    INSERT INTO recruitment_request_versions (
                        request_id, version, event_type, changed_by,
                        snapshot_json, change_summary, created_at
                    )
                    VALUES (%s, 1, 'created', %s, %s::jsonb, %s, %s)
                    """,
                    (request_id, owner_id, draft_json, "Initial recruitment request created", now),
                )
            conn.commit()
        record = self.find_by_id(request_id)
        if record is None:
            raise RuntimeError("Created request could not be read back.")
        return record

    def find_by_id(self, request_id: str) -> RecruitmentRequestRecord | None:
        with self.db.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM recruitment_requests WHERE id = %s", (request_id,))
                row = cur.fetchone()
        if row is None:
            return None
        return RecruitmentRequestRecord(
            id=row["id"],
            owner_id=row["owner_id"],
            owner_role=row["owner_role"],
            status=row["status"],
            current_step=row["current_step"],
            current_version=row["current_version"],
            draft=RecruitmentDraft.model_validate(row["draft_json"]),
            final_sheet=validate_final_recruitment_sheet(row["final_json"]) if row["final_json"] else None,
            missing_fields=list(row["missing_fields_json"]),
            ambiguities=list(row["ambiguities_json"]),
            inconsistencies=list(row["inconsistencies_json"]),
            clarifications_log=[
                ClarificationEntry.model_validate(item) for item in row["clarifications_log_json"]
            ],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
            confirmed_at=row["confirmed_at"],
            manager_confirmed=bool(row["manager_confirmed"]),
        )

    def update_state(
        self,
        *,
        request_id: str,
        status: RequestStatus,
        current_step: WorkflowStep,
        draft: RecruitmentDraft,
        final_sheet: FinalRecruitmentSheet | None,
        missing_fields: list[str],
        ambiguities: list[Any],
        inconsistencies: list[Any],
        clarifications_log: list[ClarificationEntry],
        changed_by: str,
        event_type: EventType = "updated",
        change_summary: str | None = None,
        confirmed_at: str | None = None,
        confirmed_explicitly: bool = False,
    ) -> RecruitmentRequestRecord:
        existing = self.find_by_id(request_id)
        if existing is None:
            raise LookupError(f"Recruitment request {request_id} not found.")
        next_version = existing.current_version + 1
        checked_sheet: FinalRecruitmentSheet | None = None
        if status == "ready_for_drh":
            report = validate_draft(draft)
            if not report.is_complete:
                raise ValueError(
                    "Repository guard blocked ready_for_drh transition: draft is incomplete or inconsistent."
                )
            if not confirmed_explicitly:
                raise ValueError(
                    "Repository guard blocked ready_for_drh transition: explicit manager confirmation is required."
                )
            if final_sheet is None or not confirmed_at:
                raise ValueError(
                    "Repository guard blocked ready_for_drh transition: finalSheet and confirmedAt are required."
                )
            checked_sheet = validate_final_recruitment_sheet(
                {
                    **final_sheet.model_dump(mode="json", by_alias=True),
                    "version": next_version,
                    "confirmedAt": confirmed_at,
                    "status": "ready_for_drh",
                }
            )
        if status != "ready_for_drh" and (
            final_sheet is not None or confirmed_at is not None or confirmed_explicitly
        ):
            raise ValueError("Repository guard blocked unconfirmed final sheet persistence.")

        now = utc_now()
        snapshot = checked_sheet if status == "ready_for_drh" else draft
        with self.db.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE recruitment_requests
                    SET status=%s, current_step=%s, current_version=%s,
                        draft_json=%s::jsonb, final_json=%s::jsonb,
                        missing_fields_json=%s::jsonb, ambiguities_json=%s::jsonb,
                        inconsistencies_json=%s::jsonb, clarifications_log_json=%s::jsonb,
                        updated_at=%s, confirmed_at=%s, manager_confirmed=%s
                    WHERE id=%s
                    """,
                    (
                        status,
                        current_step,
                        next_version,
                        _json_str(draft),
                        _json_str(checked_sheet) if checked_sheet else None,
                        _json_str(missing_fields),
                        _json_str(ambiguities),
                        _json_str(inconsistencies),
                        _json_str(clarifications_log),
                        now,
                        confirmed_at if status == "ready_for_drh" else None,
                        bool(confirmed_explicitly),
                        request_id,
                    ),
                )
                cur.execute(
                    """
                    INSERT INTO recruitment_request_versions (
                        request_id, version, event_type, changed_by,
                        snapshot_json, change_summary, created_at
                    )
                    VALUES (%s, %s, %s, %s, %s::jsonb, %s, %s)
                    """,
                    (
                        request_id,
                        next_version,
                        event_type,
                        changed_by,
                        _json_str(snapshot),
                        change_summary,
                        now,
                    ),
                )
            conn.commit()
        record = self.find_by_id(request_id)
        if record is None:
            raise RuntimeError("Updated request could not be read back.")
        return record

    def get_versions(self, request_id: str) -> list[RecruitmentVersionRecord]:
        with self.db.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT * FROM recruitment_request_versions WHERE request_id = %s ORDER BY version",
                    (request_id,),
                )
                rows = cur.fetchall()
        return [
            RecruitmentVersionRecord(
                version=row["version"],
                event_type=row["event_type"],
                changed_by=row["changed_by"],
                snapshot=dict(row["snapshot_json"]),
                change_summary=row["change_summary"],
                created_at=row["created_at"],
            )
            for row in rows
        ]

    def list_ready_for_drh(
        self, limit: int = 50, offset: int = 0
    ) -> tuple[list[FinalRecruitmentSheet], int]:
        with self.db.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT count(*) AS cnt FROM recruitment_requests WHERE status = 'ready_for_drh'"
                )
                total = int(cur.fetchone()["cnt"])
                cur.execute(
                    """
                    SELECT final_json FROM recruitment_requests
                    WHERE status = 'ready_for_drh'
                    ORDER BY confirmed_at DESC
                    LIMIT %s OFFSET %s
                    """,
                    (limit, offset),
                )
                rows = cur.fetchall()
        items = [validate_final_recruitment_sheet(row["final_json"]) for row in rows]
        return items, total


class PostgresMessageRepository:
    def __init__(self, db: PostgresDatabase) -> None:
        self.db = db

    def append(
        self,
        *,
        request_id: str,
        role: Literal["manager", "assistant", "system"],
        content: str,
        step: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> ConversationMessageRecord:
        created_at = utc_now()
        encoded = json.dumps(metadata, ensure_ascii=False) if metadata is not None else None
        with self.db.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO conversation_messages (
                        request_id, role, content, step, metadata_json, created_at
                    )
                    VALUES (%s, %s, %s, %s, %s::jsonb, %s)
                    RETURNING id
                    """,
                    (request_id, role, content, step, encoded, created_at),
                )
                msg_id = int(cur.fetchone()["id"])
            conn.commit()
        return ConversationMessageRecord(
            id=msg_id,
            request_id=request_id,
            role=role,
            content=content,
            step=step,
            metadata=metadata,
            created_at=created_at,
        )

    def list_by_request(self, request_id: str) -> list[ConversationMessageRecord]:
        with self.db.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT * FROM conversation_messages WHERE request_id = %s ORDER BY id",
                    (request_id,),
                )
                rows = cur.fetchall()
        return [
            ConversationMessageRecord(
                id=int(row["id"]),
                request_id=row["request_id"],
                role=row["role"],
                content=row["content"],
                step=row["step"],
                metadata=dict(row["metadata_json"]) if row["metadata_json"] is not None else None,
                created_at=row["created_at"],
            )
            for row in rows
        ]
