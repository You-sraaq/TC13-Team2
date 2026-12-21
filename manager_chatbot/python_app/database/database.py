"""Open an embedded SQLite connection and apply the packaged SQL migration."""

from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


@dataclass
class DatabaseConnection:
    db: sqlite3.Connection
    path: str

    def close(self) -> None:
        self.db.close()


def open_database(database_path: str) -> DatabaseConnection:
    path = database_path if database_path == ":memory:" else str(Path(database_path).expanduser().resolve())
    if path != ":memory:":
        Path(path).parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, timeout=5, check_same_thread=False)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA busy_timeout = 5000")
    if path != ":memory:":
        connection.execute("PRAGMA journal_mode = WAL")
    migration_path = Path(__file__).parent / "migrations" / "001_init.sql"
    with connection:
        connection.executescript(migration_path.read_text(encoding="utf-8"))
        connection.execute("INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES(1, ?)", (utc_now(),))
    return DatabaseConnection(connection, path)

