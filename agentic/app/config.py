from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


_ENV_PATH = Path(__file__).resolve().parents[1] / ".env"


class Settings(BaseSettings):
    """Runtime configuration for the Doxa Agentic AI service."""

    model_config = SettingsConfigDict(
        env_file=str(_ENV_PATH),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = "postgresql://doxa:doxa_dev_pass@localhost:5432/doxa_agentic"

    openai_api_key: str = ""
    openai_base_url: str = "https://ai-gateway.etic-club.com/v1"
    google_api_key: str = ""
    groq_api_key: str = ""
    llm_primary_provider: str = "openai"
    llm_primary_model: str = "ai-grid/Qwen/Qwen4-35B-A3B"
    llm_fast_provider: str = "openai"
    llm_fast_model: str = "ai-grid/Qwen/Qwen4-35B-A3B"

    fastembed_model: str = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
    embedding_dim: int = 384
    flashrank_model: str = "ms-marco-MultiBERT-L-12"

    backend_base_url: str = "http://localhost:4000"
    allow_mock_scope: bool = False


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
