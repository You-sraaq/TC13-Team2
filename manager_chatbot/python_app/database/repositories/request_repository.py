"""SQLite persistence with a hard ready_for_drh validation and confirmation guard."""

from __future__ import annotations

import json
import sqlite3
import uuid
from dataclasses import dataclass
from typing import Any, Literal

from ...agent.models import ClarificationEntry, FinalRecruitmentSheet, RecruitmentDraft, RequestStatus, WorkflowStep
from ...agent.validators import validate_draft
from ...agent.schema import validate_final_recruitment_sheet
from ..database import utc_now

EventType = Literal["created", "updated", "modified_before_confirm", "confirmed"]


@dataclass(frozen=True)
class RecruitmentRequestRecord:
    id: str
    owner_id: str
    owner_role: str
    status: RequestStatus
    current_step: WorkflowStep
    current_version: int
    draft: RecruitmentDraft
    final_sheet: FinalRecruitmentSheet | None
    missing_fields: list[str]
    ambiguities: list[dict[str, Any]]
    inconsistencies: list[dict[str, Any]]
    clarifications_log: list[ClarificationEntry]
    created_at: str
    updated_at: str
    confirmed_at: str | None
    manager_confirmed: bool

    def to_api_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "ownerId": self.owner_id,
            "ownerRole": self.owner_role,
            "status": self.status,
            "currentStep": self.current_step,
            "currentVersion": self.current_version,
            "draft": self.draft.to_dict(),
            "finalSheet": (
                self.final_sheet.model_dump(by_alias=True, mode="json")
                if self.final_sheet is not None
                else None
            ),
            "missingFields": self.missing_fields,
            "ambiguities": self.ambiguities,
            "inconsistencies": self.inconsistencies,
            "clarificationsLog": [
                item.model_dump(by_alias=True, mode="json")
                for item in self.clarifications_log
            ],
            "createdAt": self.created_at,
            "updatedAt": self.updated_at,
            "confirmedAt": self.confirmed_at,
            "managerConfirmed": self.manager_confirmed,
        }


@dataclass(frozen=True)
class RecruitmentVersionRecord:
    version: int
    event_type: EventType
    changed_by: str
    snapshot: dict[str, Any]
    change_summary: str | None
    created_at: str


def _json(value: Any) -> str:
    if hasattr(value, "model_dump"):
        value = value.model_dump(mode="json", by_alias=True, exclude_none=False)
    elif isinstance(value, list):
        value = [item.model_dump(mode="json", by_alias=True) if hasattr(item, "model_dump") else item for item in value]
    return json.dumps(value, ensure_ascii=False)


class RequestRepository:
    def __init__(self, db: sqlite3.Connection) -> None:
        self.db = db

    def create(self, *, owner_id: str, owner_role: str, draft: RecruitmentDraft, request_id: str | None = None) -> RecruitmentRequestRecord:
        request_id = request_id or str(uuid.uuid4())
        now = utc_now()
        with self.db:
            self.db.execute(
                "INSERT INTO recruitment_requests(id, owner_id, owner_role, status, current_step, current_version, draft_json, created_at, updated_at) VALUES (?, ?, ?, 'in_progress', 'COLLECT', 1, ?, ?, ?)",
                (request_id, owner_id, owner_role, _json(draft), now, now),
            )
            self.db.execute(
                "INSERT INTO recruitment_request_versions(request_id, version, event_type, changed_by, snapshot_json, change_summary, created_at) VALUES (?, 1, 'created', ?, ?, ?, ?)",
                (request_id, owner_id, _json(draft), "Initial recruitment request created", now),
            )
        record = self.find_by_id(request_id)
        if record is None:
            raise RuntimeError("Created request could not be read back.")
        return record

    def find_by_id(self, request_id: str) -> RecruitmentRequestRecord | None:
        row = self.db.execute("SELECT * FROM recruitment_requests WHERE id = ?", (request_id,)).fetchone()
        if row is None:
            return None
        return RecruitmentRequestRecord(
            id=row["id"], owner_id=row["owner_id"], owner_role=row["owner_role"], status=row["status"],
            current_step=row["current_step"], current_version=row["current_version"],
            draft=RecruitmentDraft.model_validate(json.loads(row["draft_json"])),
            final_sheet=validate_final_recruitment_sheet(json.loads(row["final_json"])) if row["final_json"] else None,
            missing_fields=json.loads(row["missing_fields_json"]), ambiguities=json.loads(row["ambiguities_json"]),
            inconsistencies=json.loads(row["inconsistencies_json"]),
            clarifications_log=[ClarificationEntry.model_validate(item) for item in json.loads(row["clarifications_log_json"])],
            created_at=row["created_at"], updated_at=row["updated_at"], confirmed_at=row["confirmed_at"],
            manager_confirmed=bool(row["manager_confirmed"]),
        )

    def update_state(
        self, *, request_id: str, status: RequestStatus, current_step: WorkflowStep, draft: RecruitmentDraft,
        final_sheet: FinalRecruitmentSheet | None, missing_fields: list[str], ambiguities: list[Any],
        inconsistencies: list[Any], clarifications_log: list[ClarificationEntry], changed_by: str,
        event_type: EventType = "updated", change_summary: str | None = None, confirmed_at: str | None = None,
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
                raise ValueError(f"Repository guard blocked ready_for_drh transition: draft is incomplete or inconsistent (missing=[{', '.join(report.missing_fields)}], ambiguities={len(report.ambiguities)}).")
            if not confirmed_explicitly:
                raise ValueError("Repository guard blocked ready_for_drh transition: explicit manager confirmation is required.")
            if final_sheet is None:
                raise ValueError("Repository guard blocked ready_for_drh transition: finalSheet is required.")
            if not confirmed_at:
                raise ValueError("Repository guard blocked ready_for_drh transition: confirmedAt timestamp is required.")
            checked_sheet = validate_final_recruitment_sheet({**final_sheet.model_dump(mode="json", by_alias=True), "version": next_version, "confirmedAt": confirmed_at, "status": "ready_for_drh"})
        if status != "ready_for_drh" and (final_sheet is not None or confirmed_at is not None or confirmed_explicitly):
            raise ValueError("Repository guard blocked unconfirmed final sheet persistence.")
        now = utc_now()
        snapshot = checked_sheet if status == "ready_for_drh" else draft
        with self.db:
            self.db.execute(
                "UPDATE recruitment_requests SET status=?, current_step=?, current_version=?, draft_json=?, final_json=?, missing_fields_json=?, ambiguities_json=?, inconsistencies_json=?, clarifications_log_json=?, updated_at=?, confirmed_at=?, manager_confirmed=? WHERE id=?",
                (status, current_step, next_version, _json(draft), _json(checked_sheet) if checked_sheet else None,
                 _json(missing_fields), _json(ambiguities), _json(inconsistencies), _json(clarifications_log), now,
                 confirmed_at if status == "ready_for_drh" else None, int(confirmed_explicitly), request_id),
            )
            self.db.execute(
                "INSERT INTO recruitment_request_versions(request_id, version, event_type, changed_by, snapshot_json, change_summary, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (request_id, next_version, event_type, changed_by, _json(snapshot), change_summary, now),
            )
        record = self.find_by_id(request_id)
        if record is None:
            raise RuntimeError("Updated request could not be read back.")
        return record

    def get_versions(self, request_id: str) -> list[RecruitmentVersionRecord]:
        rows = self.db.execute("SELECT * FROM recruitment_request_versions WHERE request_id=? ORDER BY version", (request_id,)).fetchall()
        return [RecruitmentVersionRecord(row["version"], row["event_type"], row["changed_by"], json.loads(row["snapshot_json"]), row["change_summary"], row["created_at"]) for row in rows]

    def list_ready_for_drh(self, limit: int = 50, offset: int = 0) -> tuple[list[FinalRecruitmentSheet], int]:
        total = self.db.execute("SELECT count(*) FROM recruitment_requests WHERE status='ready_for_drh'").fetchone()[0]
        rows = self.db.execute("SELECT final_json FROM recruitment_requests WHERE status='ready_for_drh' ORDER BY confirmed_at DESC LIMIT ? OFFSET ?", (limit, offset)).fetchall()
        items = [validate_final_recruitment_sheet(json.loads(row["final_json"])) for row in rows]
        return items, int(total)

