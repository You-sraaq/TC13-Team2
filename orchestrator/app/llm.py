from __future__ import annotations

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_groq import ChatGroq
from langchain_openai import ChatOpenAI

from app.config import Settings, get_settings


def get_chat_model(temperature: float = 0.0, settings: Settings | None = None) -> BaseChatModel:
    """Return a configured LangChain chat model aligned with sibling Doxa services."""
    settings = settings or get_settings()
    provider = settings.llm_primary_provider.lower()
    model = settings.llm_primary_model

    if provider in {"openai", "etic", "openai_compatible"}:
        return ChatOpenAI(
            model=model,
            api_key=settings.openai_api_key or None,
            base_url=settings.openai_base_url or None,
            temperature=temperature,
            timeout=45.0,
        )
    if provider == "groq":
        return ChatGroq(model=model, api_key=settings.groq_api_key or None, temperature=temperature)
    if provider == "google":
        return ChatGoogleGenerativeAI(
            model=model,
            google_api_key=settings.google_api_key or None,
            temperature=temperature,
        )
    raise ValueError(f"Unsupported LLM provider: {provider}")
