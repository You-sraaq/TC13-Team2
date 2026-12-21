"""Shared Session-3 resilience helpers: spotlighting, transient retry, repair, and usage."""

from __future__ import annotations

import asyncio
import random
import re
from collections.abc import Awaitable, Callable
from typing import Any, TypeVar

from pydantic import BaseModel, ValidationError


TModel = TypeVar("TModel", bound=BaseModel)
_TRANSIENT_STATUS_CODES = {429, 500, 502, 503, 504}


def wrap_untrusted_input(text: str) -> str:
    """Spotlight untrusted user text inside <manager_input> data delimiters."""
    safe = text.replace("</manager_input>", "<\\/manager_input>")
    return f"<manager_input>\n{safe}\n</manager_input>"


def is_transient_error(exc: Exception) -> bool:
    if isinstance(exc, TimeoutError):
        return True
    status = getattr(exc, "status_code", None) or getattr(exc, "status", None)
    if status in _TRANSIENT_STATUS_CODES:
        return True
    if status in {400, 401, 403, 404}:
        return False
    name = type(exc).__name__.lower()
    if any(tok in name for tok in ("ratelimit", "timeout", "apiconnection", "internalserver", "serviceunavailable")):
        return True
    msg = str(exc)
    return bool(re.search(r"\b(429|500|502|503|504)\b|timed?\s*out|unavailable|connection", msg, re.IGNORECASE))


async def invoke_async_with_retry(
    call_factory: Callable[[], Awaitable[Any]],
    *,
    timeout_seconds: float,
    attempts: int = 3,
    base_delay: float = 0.5,
    cap_delay: float = 8.0,
) -> Any:
    """Execute an async LLM call with timeout and exponential backoff + full jitter on transient errors."""
    for attempt in range(1, attempts + 1):
        try:
            return await asyncio.wait_for(call_factory(), timeout=timeout_seconds)
        except Exception as exc:
            if not is_transient_error(exc) or attempt == attempts:
                raise
            delay = random.uniform(0, min(cap_delay, base_delay * (2 ** attempt)))
            await asyncio.sleep(delay)


def extract_usage(raw_msg: Any) -> tuple[int, int, int]:
    meta = getattr(raw_msg, "usage_metadata", None) or {}
    in_tok = int(meta.get("input_tokens", 0) or 0)
    out_tok = int(meta.get("output_tokens", 0) or 0)
    tot_tok = int(meta.get("total_tokens", in_tok + out_tok) or 0)
    return in_tok, out_tok, tot_tok


async def invoke_structured_with_repair(
    chat_model: Any,
    schema: type[TModel],
    messages: list[tuple[str, str]],
    *,
    timeout_seconds: float,
) -> tuple[TModel, int, int, int, int]:
    """Call structured output with transient retries and a 1-time validation repair pass."""
    structured = chat_model.with_structured_output(schema, include_raw=True)
    in_tot = out_tot = tok_tot = calls = 0

    async def _run(msgs: list[tuple[str, str]]) -> Any:
        return await invoke_async_with_retry(
            lambda: structured.ainvoke(msgs),
            timeout_seconds=timeout_seconds,
        )

    result = await _run(messages)
    calls += 1

    def _parse(res: Any) -> tuple[TModel | None, str | None, tuple[int, int, int]]:
        if isinstance(res, dict) and "parsed" in res:
            usage = extract_usage(res.get("raw"))
            parsed = res.get("parsed")
            err = res.get("parsing_error")
            if parsed is not None and err is None:
                model = parsed if isinstance(parsed, schema) else schema.model_validate(parsed)
                return model, None, usage
            return None, str(err or "Output did not match schema."), usage
        model = res if isinstance(res, schema) else schema.model_validate(res)
        return model, None, (0, 0, 0)

    try:
        parsed_model, parse_err, (i1, o1, t1) = _parse(result)
    except ValidationError as exc:
        parsed_model, parse_err, (i1, o1, t1) = None, str(exc), (0, 0, 0)

    in_tot += i1
    out_tot += o1
    tok_tot += t1

    if parsed_model is not None:
        return parsed_model, in_tot, out_tot, tok_tot, calls

    repair_messages = [
        *messages,
        (
            "human",
            f"Ta sortie JSON précédente est invalide ({parse_err}). "
            "Corrige et retourne uniquement l'objet structuré valide conforme au schéma.",
        ),
    ]
    repaired_res = await _run(repair_messages)
    calls += 1
    repaired_model, repair_err, (i2, o2, t2) = _parse(repaired_res)
    in_tot += i2
    out_tot += o2
    tok_tot += t2
    if repaired_model is None:
        raise ValueError(f"Structured output repair failed: {repair_err}")
    return repaired_model, in_tot, out_tot, tok_tot, calls
