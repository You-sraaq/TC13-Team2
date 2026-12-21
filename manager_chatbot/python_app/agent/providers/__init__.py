"""Provider factory mirroring agentic/app/llm.py (OpenAI-compatible, Google Gemini, Groq, Mock)."""

from __future__ import annotations

from ...config.env import AppEnv
from ..models import LLMProviderError, Provider
from .gemini_provider import GeminiProvider
from .langchain_provider import LangChainChatProvider
from .mock_provider import MockProvider
from .openai_provider import OpenAICompatibleProvider


def create_groq_provider(env: AppEnv) -> LangChainChatProvider:
    if not env.groq_api_key.strip():
        raise LLMProviderError("GROQ_API_KEY is missing.", code="MISSING_API_KEY")
    try:
        from langchain_groq import ChatGroq
    except ImportError as exc:
        raise LLMProviderError(
            "Groq provider requires langchain-groq; install python_app/requirements.txt.",
            code="MISSING_DEPENDENCY",
            cause=exc,
        ) from exc
    chat_model = ChatGroq(
        model=env.groq_model,
        api_key=env.groq_api_key.strip(),
        temperature=env.openai_temperature,
        max_retries=0,
    )
    return LangChainChatProvider(
        provider_label="groq",
        model=env.groq_model,
        chat_model=chat_model,
        timeout_seconds=env.openai_timeout_ms / 1000,
    )


def create_provider(env: AppEnv) -> Provider:
    if env.llm_provider == "openai":
        return OpenAICompatibleProvider(
            api_key=env.openai_api_key,
            base_url=env.openai_base_url,
            model=env.openai_model,
            temperature=env.openai_temperature,
            timeout_ms=env.openai_timeout_ms,
        )
    if env.llm_provider == "gemini":
        return GeminiProvider(
            api_key=env.gemini_api_key,
            model=env.gemini_model,
            temperature=env.gemini_temperature,
            timeout_ms=env.gemini_timeout_ms,
        )
    if env.llm_provider == "groq":
        return create_groq_provider(env)
    return MockProvider()


__all__ = [
    "GeminiProvider",
    "LangChainChatProvider",
    "MockProvider",
    "OpenAICompatibleProvider",
    "create_groq_provider",
    "create_provider",
]
