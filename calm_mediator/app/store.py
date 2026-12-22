from __future__ import annotations

import asyncio
import json
from typing import Any, Protocol

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.checkpoint.memory import MemorySaver
from langgraph.checkpoint.postgres import PostgresSaver
from psycopg_pool import ConnectionPool

from app.schemas import ConflictBrief, EvaluationPV


class MediationStoreProtocol(Protocol):
    checkpointer: BaseCheckpointSaver

    async def setup(self) -> None: ...

    async def close(self) -> None: ...

    async def upsert_case(
        self, thread_id: str, pvs: list[EvaluationPV], brief: ConflictBrief
    ) -> None: ...

    async def get_case(
        self, thread_id: str
    ) -> tuple[list[EvaluationPV], ConflictBrief] | None: ...

    async def list_cases_by_application(
        self, application_id: str
    ) -> list[ConflictBrief]: ...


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


class PostgresMediationStore:
    """PostgreSQL + JSONB mediation case store paired with LangGraph PostgresSaver."""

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
                        CREATE TABLE IF NOT EXISTS mediation_cases (
                            thread_id TEXT PRIMARY KEY,
                            application_id TEXT NOT NULL,
                            status TEXT NOT NULL,
                            ready_for_stage_9 BOOLEAN NOT NULL DEFAULT FALSE,
                            notified_hr BOOLEAN NOT NULL DEFAULT FALSE,
                            pvs_json JSONB NOT NULL,
                            brief_json JSONB NOT NULL,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        );
                        CREATE INDEX IF NOT EXISTS idx_mediation_cases_application
                            ON mediation_cases (application_id, updated_at DESC);
                        """
                    )
            return pool, saver

        self._pool, self.checkpointer = await asyncio.to_thread(_init_sync)

    async def close(self) -> None:
        if self._pool is not None:
            pool = self._pool
            self._pool = None
            await asyncio.to_thread(pool.close)

    async def upsert_case(
        self, thread_id: str, pvs: list[EvaluationPV], brief: ConflictBrief
    ) -> None:
        if self._pool is None:
            raise RuntimeError("PostgresMediationStore.setup() must be called first.")
        pvs_payload = json.dumps([pv.model_dump(mode="json") for pv in pvs])
        brief_payload = json.dumps(brief.model_dump(mode="json"))

        def _upsert_sync() -> None:
            assert self._pool is not None
            with self._pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO mediation_cases (
                            thread_id, application_id, status, ready_for_stage_9,
                            notified_hr, pvs_json, brief_json, created_at, updated_at
                        )
                        VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s::jsonb, NOW(), NOW())
                        ON CONFLICT (thread_id) DO UPDATE SET
                            application_id = EXCLUDED.application_id,
                            status = EXCLUDED.status,
                            ready_for_stage_9 = EXCLUDED.ready_for_stage_9,
                            notified_hr = EXCLUDED.notified_hr,
                            pvs_json = EXCLUDED.pvs_json,
                            brief_json = EXCLUDED.brief_json,
                            updated_at = NOW();
                        """,
                        (
                            thread_id,
                            brief.application_id,
                            brief.status,
                            brief.ready_for_stage_9,
                            brief.notified_hr,
                            pvs_payload,
                            brief_payload,
                        ),
                    )

        await asyncio.to_thread(_upsert_sync)

    async def get_case(
        self, thread_id: str
    ) -> tuple[list[EvaluationPV], ConflictBrief] | None:
        if self._pool is None:
            raise RuntimeError("PostgresMediationStore.setup() must be called first.")

        def _get_sync() -> tuple[list[EvaluationPV], ConflictBrief] | None:
            assert self._pool is not None
            with self._pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        "SELECT pvs_json, brief_json FROM mediation_cases WHERE thread_id = %s",
                        (thread_id,),
                    )
                    row = cur.fetchone()
                    if row is None:
                        return None
                    raw_pvs, raw_brief = row
                    pvs = [EvaluationPV.model_validate(item) for item in raw_pvs]
                    brief = ConflictBrief.model_validate(raw_brief)
                    return pvs, brief

        return await asyncio.to_thread(_get_sync)

    async def list_cases_by_application(
        self, application_id: str
    ) -> list[ConflictBrief]:
        if self._pool is None:
            raise RuntimeError("PostgresMediationStore.setup() must be called first.")

        def _list_sync() -> list[ConflictBrief]:
            assert self._pool is not None
            with self._pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT brief_json
                        FROM mediation_cases
                        WHERE application_id = %s
                        ORDER BY updated_at DESC
                        """,
                        (application_id,),
                    )
                    return [
                        ConflictBrief.model_validate(row[0]) for row in cur.fetchall()
                    ]

        return await asyncio.to_thread(_list_sync)


class InMemoryMediationStore:
    """In-memory mediation store + LangGraph MemorySaver for standalone unit tests."""

    def __init__(self) -> None:
        self.checkpointer: BaseCheckpointSaver = MemorySaver()
        self._cases: dict[str, tuple[list[dict[str, Any]], dict[str, Any]]] = {}

    async def setup(self) -> None:
        return None

    async def close(self) -> None:
        return None

    async def upsert_case(
        self, thread_id: str, pvs: list[EvaluationPV], brief: ConflictBrief
    ) -> None:
        self._cases[thread_id] = (
            [pv.model_dump(mode="json") for pv in pvs],
            brief.model_dump(mode="json"),
        )

    async def get_case(
        self, thread_id: str
    ) -> tuple[list[EvaluationPV], ConflictBrief] | None:
        entry = self._cases.get(thread_id)
        if entry is None:
            return None
        raw_pvs, raw_brief = entry
        return (
            [EvaluationPV.model_validate(item) for item in raw_pvs],
            ConflictBrief.model_validate(raw_brief),
        )

    async def list_cases_by_application(
        self, application_id: str
    ) -> list[ConflictBrief]:
        return [
            ConflictBrief.model_validate(raw_brief)
            for _, raw_brief in self._cases.values()
            if raw_brief.get("application_id") == application_id
        ]
