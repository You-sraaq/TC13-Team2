"""OpenAI-compatible provider (ETIC AI Gateway / Qwen4-35B-A3B) via LangChainChatProvider."""

from __future__ import annotations

from ..models import LLMProviderError
from .langchain_provider import LangChainChatProvider


class OpenAICompatibleProvider(LangChainChatProvider):
    def __init__(
        self,
        *,
        api_key: str,
        base_url: str,
        model: str,
        temperature: float = 0.0,
        timeout_ms: int = 45000,
    ) -> None:
        if not api_key.strip():
            raise LLMProviderError("OPENAI_API_KEY is missing.", code="MISSING_API_KEY")
        try:
            from langchain_openai import ChatOpenAI
        except ImportError as exc:
            raise LLMProviderError(
                "OpenAI-compatible provider requires langchain-openai; install python_app/requirements.txt.",
                code="MISSING_DEPENDENCY",
                cause=exc,
            ) from exc
        timeout_seconds = timeout_ms / 1000
        chat_model = ChatOpenAI(
            api_key=api_key.strip(),
            base_url=base_url.strip() or None,
            model=model,
            temperature=temperature,
            timeout=timeout_seconds,
            max_retries=0,
        )
        super().__init__(
            provider_label="openai",
            model=model,
            chat_model=chat_model,
            timeout_seconds=timeout_seconds,
        )
