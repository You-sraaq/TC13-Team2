from __future__ import annotations

import asyncio
import json
from typing import Any, Protocol

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.checkpoint.memory import MemorySaver
from langgraph.checkpoint.postgres import PostgresSaver
from psycopg_pool import ConnectionPool

from app.schemas import ScheduleBrief


class SchedulerStoreProtocol(Protocol):
    checkpointer: BaseCheckpointSaver

    async def setup(self) -> None: ...

    async def close(self) -> None: ...

    async def upsert_session(self, thread_id: str, brief: ScheduleBrief) -> None: ...

    async def get_session(self, thread_id: str) -> ScheduleBrief | None: ...

    async def get_candidate_reschedules(
        self, application_id: str, interview_type: str
    ) -> tuple[int, list[str]]: ...

    async def record_candidate_refusal(
        self, application_id: str, interview_type: str, refused_start_iso: str | None
    ) -> int: ...

    async def get_cached_intent(self, key: str) -> dict[str, Any] | None: ...

    async def set_cached_intent(self, key: str, payload: dict[str, Any]) -> None: ...


class AsyncThreadPostgresSaver(PostgresSaver):
    """Wraps sync PostgresSaver methods in asyncio.to_thread for Windows ProactorEventLoop."""

    async def aget_tuple(self, config: dict[str, Any]) -> Any:
        return await asyncio.to_thread(self.get_tuple, config)

    async def alist(
        self,
        config: dict[str, Any] | None,
        *,
        filter: dict[str, Any] | None = None,
        before: dict[str, Any] | None = None,
        limit: int | None = None,
    ):
        items = await asyncio.to_thread(
            lambda: list(self.list(config, filter=filter, before=before, limit=limit))
        )
        for item in items:
            yield item

    async def aput(
        self,
        config: dict[str, Any],
        checkpoint: Any,
        metadata: Any,
        new_versions: Any,
    ) -> dict[str, Any]:
        return await asyncio.to_thread(
            self.put, config, checkpoint, metadata, new_versions
        )

    async def aput_writes(
        self,
        config: dict[str, Any],
        writes: Any,
        task_id: str,
        task_path: str = "",
    ) -> None:
        await asyncio.to_thread(self.put_writes, config, writes, task_id, task_path)


class PostgresSchedulerStore:
    """PostgreSQL store for scheduler agent state, 2-chance candidate counters, and intent cache."""

    def __init__(self, database_url: str) -> None:
        self._database_url = database_url
        self._pool: ConnectionPool | None = None
        self.checkpointer: BaseCheckpointSaver = MemorySaver()

    async def setup(self) -> None:
        def _init_sync() -> tuple[ConnectionPool, AsyncThreadPostgresSaver]:
            pool = ConnectionPool(
                conninfo=self._database_url,
                min_size=1,
                max_size=5,
                kwargs={"autocommit": True},
                open=True,
            )
            saver = AsyncThreadPostgresSaver(pool)
            saver.setup()
            with pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        CREATE TABLE IF NOT EXISTS scheduler_sessions (
                            thread_id TEXT PRIMARY KEY,
                            application_id TEXT,
                            action TEXT NOT NULL,
                            status TEXT NOT NULL,
                            brief_json JSONB NOT NULL,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        );
                        CREATE TABLE IF NOT EXISTS candidate_interview_chances (
                            application_id TEXT NOT NULL,
                            interview_type TEXT NOT NULL,
                            reschedules_used INT NOT NULL DEFAULT 0,
                            refused_starts_json JSONB NOT NULL DEFAULT '[]'::jsonb,
                            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            PRIMARY KEY (application_id, interview_type)
                        );
                        CREATE TABLE IF NOT EXISTS scheduler_llm_cache (
                            cache_key TEXT PRIMARY KEY,
                            payload_json JSONB NOT NULL,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        );
                        """
                    )
            return pool, saver

        self._pool, self.checkpointer = await asyncio.to_thread(_init_sync)

    async def close(self) -> None:
        if self._pool is not None:
            pool = self._pool
            self._pool = None
            await asyncio.to_thread(pool.close)

    async def upsert_session(self, thread_id: str, brief: ScheduleBrief) -> None:
        if self._pool is None:
            raise RuntimeError("PostgresSchedulerStore.setup() must be called first.")
        payload = json.dumps(brief.model_dump(mode="json"))

        def _sync() -> None:
            assert self._pool is not None
            with self._pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO scheduler_sessions (
                            thread_id, application_id, action, status, brief_json, created_at, updated_at
                        )
                        VALUES (%s, %s, %s, %s, %s::jsonb, NOW(), NOW())
                        ON CONFLICT (thread_id) DO UPDATE SET
                            application_id = EXCLUDED.application_id,
                            action = EXCLUDED.action,
                            status = EXCLUDED.status,
                            brief_json = EXCLUDED.brief_json,
                            updated_at = NOW();
                        """,
                        (thread_id, brief.application_id, brief.action, brief.status, payload),
                    )

        await asyncio.to_thread(_sync)

    async def get_session(self, thread_id: str) -> ScheduleBrief | None:
        if self._pool is None:
            raise RuntimeError("PostgresSchedulerStore.setup() must be called first.")

        def _sync() -> ScheduleBrief | None:
            assert self._pool is not None
            with self._pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        "SELECT brief_json FROM scheduler_sessions WHERE thread_id = %s",
                        (thread_id,),
                    )
                    row = cur.fetchone()
                    return ScheduleBrief.model_validate(row[0]) if row else None

        return await asyncio.to_thread(_sync)

    async def get_candidate_reschedules(
        self, application_id: str, interview_type: str
    ) -> tuple[int, list[str]]:
        if self._pool is None:
            raise RuntimeError("PostgresSchedulerStore.setup() must be called first.")

        def _sync() -> tuple[int, list[str]]:
            assert self._pool is not None
            with self._pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT reschedules_used, refused_starts_json
                        FROM candidate_interview_chances
                        WHERE application_id = %s AND interview_type = %s
                        """,
                        (application_id, interview_type),
                    )
                    row = cur.fetchone()
                    if not row:
                        return 0, []
                    return int(row[0]), [str(x) for x in (row[1] or [])]

        return await asyncio.to_thread(_sync)

    async def record_candidate_refusal(
        self, application_id: str, interview_type: str, refused_start_iso: str | None
    ) -> int:
        if self._pool is None:
            raise RuntimeError("PostgresSchedulerStore.setup() must be called first.")

        def _sync() -> int:
            assert self._pool is not None
            with self._pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT reschedules_used, refused_starts_json
                        FROM candidate_interview_chances
                        WHERE application_id = %s AND interview_type = %s
                        FOR UPDATE
                        """,
                        (application_id, interview_type),
                    )
                    row = cur.fetchone()
                    used = int(row[0]) if row else 0
                    refused = list(row[1] or []) if row else []
                    used += 1
                    if refused_start_iso and refused_start_iso not in refused:
                        refused.append(refused_start_iso)
                    cur.execute(
                        """
                        INSERT INTO candidate_interview_chances (
                            application_id, interview_type, reschedules_used, refused_starts_json, updated_at
                        )
                        VALUES (%s, %s, %s, %s::jsonb, NOW())
                        ON CONFLICT (application_id, interview_type) DO UPDATE SET
                            reschedules_used = EXCLUDED.reschedules_used,
                            refused_starts_json = EXCLUDED.refused_starts_json,
                            updated_at = NOW();
                        """,
                        (application_id, interview_type, used, json.dumps(refused)),
                    )
                    return used

        return await asyncio.to_thread(_sync)

    async def get_cached_intent(self, key: str) -> dict[str, Any] | None:
        if self._pool is None:
            raise RuntimeError("PostgresSchedulerStore.setup() must be called first.")

        def _sync() -> dict[str, Any] | None:
            assert self._pool is not None
            with self._pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        "SELECT payload_json FROM scheduler_llm_cache WHERE cache_key = %s",
                        (key,),
                    )
                    row = cur.fetchone()
                    return dict(row[0]) if row else None

        return await asyncio.to_thread(_sync)

    async def set_cached_intent(self, key: str, payload: dict[str, Any]) -> None:
        if self._pool is None:
            raise RuntimeError("PostgresSchedulerStore.setup() must be called first.")

        def _sync() -> None:
            assert self._pool is not None
            with self._pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO scheduler_llm_cache (cache_key, payload_json, created_at)
                        VALUES (%s, %s::jsonb, NOW())
                        ON CONFLICT (cache_key) DO NOTHING;
                        """,
                        (key, json.dumps(payload)),
                    )

        await asyncio.to_thread(_sync)


class InMemorySchedulerStore:
    """In-memory scheduler store + LangGraph MemorySaver for unit tests."""

    def __init__(self) -> None:
        self.checkpointer: BaseCheckpointSaver = MemorySaver()
        self._sessions: dict[str, dict[str, Any]] = {}
        self._chances: dict[tuple[str, str], tuple[int, list[str]]] = {}
        self._cache: dict[str, dict[str, Any]] = {}

    async def setup(self) -> None:
        return None

    async def close(self) -> None:
        return None

    async def upsert_session(self, thread_id: str, brief: ScheduleBrief) -> None:
        self._sessions[thread_id] = brief.model_dump(mode="json")

    async def get_session(self, thread_id: str) -> ScheduleBrief | None:
        raw = self._sessions.get(thread_id)
        return ScheduleBrief.model_validate(raw) if raw else None

    async def get_candidate_reschedules(
        self, application_id: str, interview_type: str
    ) -> tuple[int, list[str]]:
        used, refused = self._chances.get((application_id, interview_type), (0, []))
        return used, list(refused)

    async def record_candidate_refusal(
        self, application_id: str, interview_type: str, refused_start_iso: str | None
    ) -> int:
        used, refused = self._chances.get((application_id, interview_type), (0, []))
        used += 1
        updated = list(refused)
        if refused_start_iso and refused_start_iso not in updated:
            updated.append(refused_start_iso)
        self._chances[(application_id, interview_type)] = (used, updated)
        return used

    async def get_cached_intent(self, key: str) -> dict[str, Any] | None:
        raw = self._cache.get(key)
        return dict(raw) if raw else None

    async def set_cached_intent(self, key: str, payload: dict[str, Any]) -> None:
        self._cache.setdefault(key, dict(payload))
