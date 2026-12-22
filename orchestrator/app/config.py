from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


_ENV_PATH = Path(__file__).resolve().parents[1] / ".env"


class Settings(BaseSettings):
    """Runtime configuration for the Doxa Agent Orchestrator service."""

    model_config = SettingsConfigDict(
        env_file=str(_ENV_PATH),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    host: str = "127.0.0.1"
    port: int = 8005

    database_url: str = ""
    default_timezone: str = "Africa/Algiers"

    openai_api_key: str = ""
    openai_base_url: str = "https://ai-gateway.etic-club.com/v1"
    llm_primary_provider: str = "openai"
    llm_primary_model: str = "ai-grid/Qwen/Qwen4-35B-A3B"
    google_api_key: str = ""
    groq_api_key: str = ""

    # Connected Doxa Backend & AI microservices
    backend_base_url: str = "http://localhost:4000"
    agentic_rag_url: str = "http://localhost:8001"
    manager_chatbot_url: str = "http://localhost:8002"
    calm_mediator_url: str = "http://localhost:8003"
    interview_scheduler_url: str = "http://localhost:8004"

    # Session 3 RunBudget & loop guardrails
    max_orchestrator_steps: int = 12
    max_model_calls: int = 10
    max_tokens: int = 30000

    allow_mock_scope: bool = False
    cors_allowed_origins: str = "http://localhost:3000,http://localhost:5173"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
