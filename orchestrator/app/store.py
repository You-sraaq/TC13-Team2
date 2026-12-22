from __future__ import annotations

import asyncio
import json
from typing import Any, Protocol

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool


class OrchestratorStoreProtocol(Protocol):
    async def setup(self) -> None: ...
    async def close(self) -> None: ...
    async def save_session(self, thread_id: str, state: dict[str, Any]) -> None: ...
    async def get_session(self, thread_id: str) -> dict[str, Any] | None: ...


class InMemoryOrchestratorStore:
    def __init__(self) -> None:
        self._sessions: dict[str, dict[str, Any]] = {}
        self._lock = asyncio.Lock()

    async def setup(self) -> None:
        return None

    async def close(self) -> None:
        return None

    async def save_session(self, thread_id: str, state: dict[str, Any]) -> None:
        async with self._lock:
            self._sessions[thread_id] = json.loads(json.dumps(state, default=str))

    async def get_session(self, thread_id: str) -> dict[str, Any] | None:
        async with self._lock:
            val = self._sessions.get(thread_id)
            return json.loads(json.dumps(val)) if val is not None else None


class PostgresOrchestratorStore:
    """Durable JSONB checkpoint store in PostgreSQL (Windows ProactorEventLoop safe)."""

    def __init__(self, dsn: str) -> None:
        self._dsn = dsn
        self._pool: ConnectionPool | None = None

    def _setup_sync(self) -> None:
        if self._pool is None:
            self._pool = ConnectionPool(
                conninfo=self._dsn,
                min_size=1,
                max_size=6,
                kwargs={"row_factory": dict_row},
            )
            self._pool.wait()
        with self._pool.connection() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS orchestrator_sessions (
                    thread_id TEXT PRIMARY KEY,
                    state JSONB NOT NULL,
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
                """
            )
            conn.commit()

    def _close_sync(self) -> None:
        if self._pool is not None:
            self._pool.close()
            self._pool = None

    def _save_sync(self, thread_id: str, encoded: str) -> None:
        assert self._pool is not None
        with self._pool.connection() as conn:
            conn.execute(
                """
                INSERT INTO orchestrator_sessions (thread_id, state, updated_at)
                VALUES (%s, %s::jsonb, NOW())
                ON CONFLICT (thread_id) DO UPDATE
                SET state = EXCLUDED.state, updated_at = NOW()
                """,
                (thread_id, encoded),
            )
            conn.commit()

    def _get_sync(self, thread_id: str) -> dict[str, Any] | None:
        assert self._pool is not None
        with self._pool.connection() as conn:
            cur = conn.execute(
                "SELECT state FROM orchestrator_sessions WHERE thread_id = %s",
                (thread_id,),
            )
            row = cur.fetchone()
            return dict(row["state"]) if row else None

    def _delete_sync(self, thread_id: str) -> None:
        if self._pool is None:
            return
        with self._pool.connection() as conn:
            conn.execute("DELETE FROM orchestrator_sessions WHERE thread_id = %s", (thread_id,))
            conn.commit()

    async def setup(self) -> None:
        await asyncio.to_thread(self._setup_sync)

    async def close(self) -> None:
        await asyncio.to_thread(self._close_sync)

    async def save_session(self, thread_id: str, state: dict[str, Any]) -> None:
        encoded = json.dumps(state, default=str)
        await asyncio.to_thread(self._save_sync, thread_id, encoded)

    async def get_session(self, thread_id: str) -> dict[str, Any] | None:
        return await asyncio.to_thread(self._get_sync, thread_id)

    async def delete_session(self, thread_id: str) -> None:
        await asyncio.to_thread(self._delete_sync, thread_id)
