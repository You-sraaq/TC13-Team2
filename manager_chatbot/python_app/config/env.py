"""Small standard-library .env loader and deterministic configuration checks."""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Mapping


class ConfigurationError(ValueError):
    pass


@dataclass(frozen=True)
class AppEnv:
    port: int = 3001
    host: str = "127.0.0.1"
    node_env: str = "development"
    database_path: str = "./data/doxa.sqlite"
    database_url: str = ""
    llm_provider: str = "mock"
    openai_api_key: str = ""
    openai_base_url: str = "https://ai-gateway.etic-club.com/v1"
    openai_model: str = "ai-grid/Qwen/Qwen4-35B-A3B"
    openai_temperature: float = 0.0
    openai_timeout_ms: int = 45000
    max_turns_per_request: int = 20
    max_tokens_per_request: int = 40000
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    gemini_temperature: float = 0.2
    gemini_timeout_ms: int = 20000
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    auth_mode: str = "dev"
    api_auth_token: str = ""
    backend_base_url: str = "http://localhost:8000"
    allow_mock_scope: bool = True
    cors_allowed_origins: str = "http://localhost:3000,http://localhost:5173"
    cors_origins: tuple[str, ...] = ()


def load_dotenv(path: str | Path = ".env", environ: dict[str, str] | None = None) -> None:
    """Load simple KEY=value lines without replacing existing environment values."""
    target = os.environ if environ is None else environ
    file_path = Path(path)
    if not file_path.is_file():
        return
    for raw_line in file_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].strip()
        key, separator, value = line.partition("=")
        if not separator or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key.strip()):
            continue
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        elif " #" in value:
            value = value.split(" #", 1)[0].rstrip()
        if key not in target:
            target[key] = value


def _integer(values: Mapping[str, str | None], key: str, default: int, low: int, high: int) -> int:
    raw = values.get(key)
    try:
        value = default if raw is None or not raw.strip() else int(raw.strip())
    except ValueError as exc:
        raise ConfigurationError(f"Invalid environment configuration: {key}: expected an integer.") from exc
    if not low <= value <= high:
        raise ConfigurationError(f"Invalid environment configuration: {key}: must be between {low} and {high}.")
    return value


_DEFAULT_DOTENV_PATH = Path(__file__).resolve().parents[2] / ".env"


def load_env(
    overrides: Mapping[str, str | None] | None = None,
    *,
    dotenv_path: str | Path | None = None,
    environ: Mapping[str, str] | None = None,
) -> AppEnv:
    """Load values, apply defaults, and enforce the same guards as the TS app."""
    dotenv_values: dict[str, str] = {}
    load_dotenv(_DEFAULT_DOTENV_PATH if dotenv_path is None else dotenv_path, dotenv_values)
    merged: dict[str, str | None] = {**dotenv_values, **dict(os.environ if environ is None else environ)}
    if overrides:
        merged.update(overrides)

    node_env = (merged.get("NODE_ENV") or "development").strip()
    llm_provider = (merged.get("LLM_PROVIDER") or "mock").strip()
    auth_mode = (merged.get("AUTH_MODE") or "dev").strip()
    host = (merged.get("HOST") or "127.0.0.1").strip()
    database_path = (merged.get("DATABASE_PATH") or "./data/doxa.sqlite").strip()
    database_url = (merged.get("DATABASE_URL") or "").strip()
    openai_api_key = (merged.get("OPENAI_API_KEY") or "").strip()
    openai_base_url = (merged.get("OPENAI_BASE_URL") or "https://ai-gateway.etic-club.com/v1").strip()
    openai_model = (merged.get("OPENAI_MODEL") or "ai-grid/Qwen/Qwen4-35B-A3B").strip()
    gemini_model = (merged.get("GEMINI_MODEL") or "gemini-2.5-flash").strip()
    groq_api_key = (merged.get("GROQ_API_KEY") or "").strip()
    groq_model = (merged.get("GROQ_MODEL") or "llama-3.3-70b-versatile").strip()
    api_auth_token = (merged.get("API_AUTH_TOKEN") or "").strip()
    gemini_api_key = (merged.get("GEMINI_API_KEY") or "").strip()
    backend_base_url = (merged.get("BACKEND_BASE_URL") or "http://localhost:8000").strip()
    raw_mock_scope = (merged.get("ALLOW_MOCK_SCOPE") or "true").strip().lower()
    allow_mock_scope = raw_mock_scope not in {"0", "false", "no"}

    if node_env not in {"development", "production", "test"}:
        raise ConfigurationError("Invalid environment configuration: NODE_ENV: unsupported value.")
    if llm_provider not in {"gemini", "openai", "groq", "mock"}:
        raise ConfigurationError("Invalid environment configuration: LLM_PROVIDER: unsupported value.")
    if auth_mode not in {"dev", "api_key"}:
        raise ConfigurationError("Invalid environment configuration: AUTH_MODE: unsupported value.")
    if not host or not database_path or not gemini_model or not openai_model:
        raise ConfigurationError("Invalid environment configuration: HOST, DATABASE_PATH, GEMINI_MODEL and OPENAI_MODEL must not be empty.")

    port = _integer(merged, "PORT", 3001, 1, 65535)
    timeout = _integer(merged, "GEMINI_TIMEOUT_MS", 20000, 1000, 120000)
    openai_timeout = _integer(merged, "OPENAI_TIMEOUT_MS", 45000, 1000, 120000)
    max_turns = _integer(merged, "MAX_TURNS_PER_REQUEST", 20, 1, 200)
    max_tokens = _integer(merged, "MAX_TOKENS_PER_REQUEST", 40000, 500, 1000000)
    raw_openai_temp = merged.get("OPENAI_TEMPERATURE")
    if raw_openai_temp is None or not raw_openai_temp.strip():
        openai_temperature = 0.0
    else:
        try:
            openai_temperature = float(raw_openai_temp.strip())
        except ValueError as exc:
            raise ConfigurationError("Invalid environment configuration: OPENAI_TEMPERATURE: expected a number.") from exc
        if not 0 <= openai_temperature <= 2:
            raise ConfigurationError("Invalid environment configuration: OPENAI_TEMPERATURE: must be between 0 and 2.")
    raw_temperature = merged.get("GEMINI_TEMPERATURE")
    if raw_temperature is None or not raw_temperature.strip():
        temperature = 0.2
    else:
        try:
            temperature = float(raw_temperature.strip())
        except ValueError as exc:
            raise ConfigurationError("Invalid environment configuration: GEMINI_TEMPERATURE: expected a number.") from exc
        if not 0 <= temperature <= 2:
            raise ConfigurationError("Invalid environment configuration: GEMINI_TEMPERATURE: must be between 0 and 2.")

    if auth_mode == "api_key" and len(api_auth_token) < 16:
        raise ConfigurationError(
            "Invalid environment configuration: API_AUTH_TOKEN must be at least 16 characters when AUTH_MODE=api_key."
        )
    if llm_provider == "gemini" and not gemini_api_key:
        raise ConfigurationError(
            "Invalid environment configuration: GEMINI_API_KEY is required when LLM_PROVIDER=gemini."
        )
    if llm_provider == "openai" and not openai_api_key:
        raise ConfigurationError(
            "Invalid environment configuration: OPENAI_API_KEY is required when LLM_PROVIDER=openai."
        )
    if llm_provider == "groq" and not groq_api_key:
        raise ConfigurationError(
            "Invalid environment configuration: GROQ_API_KEY is required when LLM_PROVIDER=groq."
        )
    if node_env == "production" and auth_mode == "dev":
        raise ConfigurationError(
            "Invalid environment configuration: AUTH_MODE=dev is forbidden in production. Configure api_key or integrate DOXA JWT auth."
        )

    raw_origins = merged.get("CORS_ALLOWED_ORIGINS") or "http://localhost:3000,http://localhost:5173"
    cors_origins = tuple(
        normalized
        for item in raw_origins.split(",")
        if (normalized := item.strip().rstrip("/")).strip() and normalized != "*"
    )
    return AppEnv(
        port=port,
        host=host,
        node_env=node_env,
        database_path=database_path,
        database_url=database_url,
        llm_provider=llm_provider,
        openai_api_key=openai_api_key,
        openai_base_url=openai_base_url,
        openai_model=openai_model,
        openai_temperature=openai_temperature,
        openai_timeout_ms=openai_timeout,
        max_turns_per_request=max_turns,
        max_tokens_per_request=max_tokens,
        gemini_api_key=gemini_api_key,
        gemini_model=gemini_model,
        gemini_temperature=temperature,
        gemini_timeout_ms=timeout,
        groq_api_key=groq_api_key,
        groq_model=groq_model,
        auth_mode=auth_mode,
        api_auth_token=api_auth_token,
        backend_base_url=backend_base_url,
        allow_mock_scope=allow_mock_scope,
        cors_allowed_origins=raw_origins,
        cors_origins=cors_origins,
    )

