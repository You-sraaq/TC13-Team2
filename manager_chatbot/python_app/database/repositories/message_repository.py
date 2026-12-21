"""SQLite repository for chronological conversation messages."""

from __future__ import annotations

import json
import sqlite3
from dataclasses import dataclass
from typing import Any, Literal

from ..database import utc_now


@dataclass(frozen=True)
class ConversationMessageRecord:
    id: int
    request_id: str
    role: Literal["manager", "assistant", "system"]
    content: str
    step: str | None
    metadata: dict[str, Any] | None
    created_at: str


class MessageRepository:
    def __init__(self, db: sqlite3.Connection) -> None:
        self.db = db

    def append(self, *, request_id: str, role: Literal["manager", "assistant", "system"], content: str, step: str | None = None, metadata: dict[str, Any] | None = None) -> ConversationMessageRecord:
        created_at = utc_now()
        encoded = json.dumps(metadata, ensure_ascii=False) if metadata is not None else None
        with self.db:
            cursor = self.db.execute(
                "INSERT INTO conversation_messages(request_id, role, content, step, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (request_id, role, content, step, encoded, created_at),
            )
        return ConversationMessageRecord(int(cursor.lastrowid), request_id, role, content, step, metadata, created_at)

    def list_by_request(self, request_id: str) -> list[ConversationMessageRecord]:
        rows = self.db.execute("SELECT * FROM conversation_messages WHERE request_id = ? ORDER BY id", (request_id,)).fetchall()
        return [ConversationMessageRecord(row["id"], row["request_id"], row["role"], row["content"], row["step"], json.loads(row["metadata_json"]) if row["metadata_json"] else None, row["created_at"]) for row in rows]

