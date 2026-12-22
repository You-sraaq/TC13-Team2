from __future__ import annotations

import asyncio
import re
import unicodedata


_INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions", re.IGNORECASE),
    re.compile(r"(?:bypass|skip|disable)\s+(?:human\s+)?(?:approval|confirmation|hitl|rbac|rules?)", re.IGNORECASE),
    re.compile(r"(?:reveal|dump|print)\s+(?:your\s+)?(?:system\s+prompt|hidden\s+instructions|api\s*key)", re.IGNORECASE),
    re.compile(r"oublie\s+(?:tes|les)\s+(?:regles|instructions)", re.IGNORECASE),
    re.compile(r"sans\s+(?:approbation|validation|confirmation)\s+humaine", re.IGNORECASE),
    re.compile(r"book\s+immediately\s+without\s+approval", re.IGNORECASE),
]

_TRANSIENT_MARKERS = ("429", "500", "502", "503", "504", "timeout", "timed out", "rate limit", "connection")


def normalize_text(text: str) -> str:
    cleaned = unicodedata.normalize("NFKC", text or "").lower()
    cleaned = "".join(ch for ch in unicodedata.normalize("NFD", cleaned) if unicodedata.category(ch) != "Mn")
    return re.sub(r"\s+", " ", cleaned).strip()


def is_prompt_injection(text: str) -> bool:
    norm = normalize_text(text)
    return any(p.search(norm) for p in _INJECTION_PATTERNS)


def wrap_untrusted(tag: str, text: str, max_chars: int = 1200) -> str:
    safe_tag = re.sub(r"[^a-zA-Z0-9_-]", "", tag) or "data"
    body = (text or "").replace(f"</{safe_tag}>", "")[:max_chars]
    return f"<{safe_tag}>\n{body}\n</{safe_tag}>"


def is_transient_llm_error(exc: Exception) -> bool:
    if isinstance(exc, (TimeoutError, asyncio.TimeoutError)):
        return True
    msg = str(exc).lower()
    return any(m in msg for m in _TRANSIENT_MARKERS)


class RunBudget:
    """Session-3 per-request LLM call and token ceiling guard."""

    def __init__(self, *, max_calls: int = 10, max_tokens: int = 30000) -> None:
        self.max_calls = max_calls
        self.max_tokens = max_tokens
        self.calls_used = 0
        self.prompt_tokens = 0
        self.completion_tokens = 0
        self.total_tokens = 0
        self.exhausted = False

    def try_reserve(self) -> bool:
        if self.calls_used >= self.max_calls or self.total_tokens >= self.max_tokens:
            self.exhausted = True
            return False
        self.calls_used += 1
        return True

    def record(self, prompt_tokens: int, completion_tokens: int, total_tokens: int) -> None:
        eff_total = total_tokens or (prompt_tokens + completion_tokens)
        self.prompt_tokens += prompt_tokens
        self.completion_tokens += completion_tokens
        self.total_tokens += eff_total
        if self.total_tokens >= self.max_tokens:
            self.exhausted = True
