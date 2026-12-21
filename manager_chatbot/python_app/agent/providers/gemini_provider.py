"""Google Gemini provider via LangChainChatProvider."""

from __future__ import annotations

from ..models import LLMProviderError
from .langchain_provider import LangChainChatProvider


class GeminiProvider(LangChainChatProvider):
    def __init__(self, *, api_key: str, model: str, temperature: float, timeout_ms: int) -> None:
        if not api_key.strip():
            raise LLMProviderError("GEMINI_API_KEY is missing.", code="MISSING_API_KEY")
        try:
            from langchain_google_genai import ChatGoogleGenerativeAI
        except ImportError as exc:
            raise LLMProviderError(
                "Gemini provider requires langchain-google-genai; install python_app/requirements.txt.",
                code="MISSING_DEPENDENCY",
                cause=exc,
            ) from exc
        chat_model = ChatGoogleGenerativeAI(
            api_key=api_key.strip(),
            model=model,
            temperature=temperature,
            max_retries=0,
        )
        super().__init__(
            provider_label="gemini",
            model=model,
            chat_model=chat_model,
            timeout_seconds=timeout_ms / 1000,
        )
