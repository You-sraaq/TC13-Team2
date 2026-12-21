"""Repository backend factory choosing PostgreSQL (when DATABASE_URL is set) or SQLite."""

from __future__ import annotations

from typing import Any

from ..config.env import AppEnv
from .checkpointer import AsyncThreadPostgresSaver
from .database import open_database
from .postgres import PostgresDatabase
from .protocols import MessageStore, RequestStore
from .repositories.message_repository import MessageRepository
from .repositories.postgres_repositories import PostgresMessageRepository, PostgresRequestRepository
from .repositories.request_repository import RequestRepository


class _CompositeConnection:
    def __init__(self, pg: PostgresDatabase, checkpointer: AsyncThreadPostgresSaver) -> None:
        self.pg = pg
        self.checkpointer = checkpointer

    def close(self) -> None:
        self.checkpointer.close()
        self.pg.close()


def open_repositories(env: AppEnv) -> tuple[Any, RequestStore, MessageStore, str]:
    if env.database_url:
        pg = PostgresDatabase(env.database_url)
        pg.open()
        pg.init_schema()
        ckpt = AsyncThreadPostgresSaver(env.database_url)
        return _CompositeConnection(pg, ckpt), PostgresRequestRepository(pg), PostgresMessageRepository(pg), "postgres"

    sqlite_conn = open_database(env.database_path)
    return sqlite_conn, RequestRepository(sqlite_conn.db), MessageRepository(sqlite_conn.db), "sqlite"
