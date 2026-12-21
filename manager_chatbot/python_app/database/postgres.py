"""PostgreSQL connection pool and schema initializer for DOXA Manager Chatbot."""

from __future__ import annotations

from pathlib import Path

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool


_PG_SCHEMA_PATH = Path(__file__).parent / "migrations" / "001_init_pg.sql"


class PostgresDatabase:
    def __init__(self, dsn: str) -> None:
        self._dsn = dsn
        self._pool: ConnectionPool | None = None

    def open(self) -> None:
        if self._pool is None:
            self._pool = ConnectionPool(
                conninfo=self._dsn,
                min_size=1,
                max_size=10,
                kwargs={"row_factory": dict_row},
            )
            self._pool.wait()

    def close(self) -> None:
        if self._pool is not None:
            self._pool.close()
            self._pool = None

    @property
    def pool(self) -> ConnectionPool:
        if self._pool is None:
            self.open()
        assert self._pool is not None
        return self._pool

    def init_schema(self) -> None:
        sql = _PG_SCHEMA_PATH.read_text(encoding="utf-8")
        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(sql)
            conn.commit()
