from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from typing import Any


_INJECTION_PATTERNS = (
    r"\b(ignore|disregard|forget|bypass|override)\b.{0,70}\b(rules?|instructions?|policy|security|previous|system)\b",
    r"\b(oublie|ignore|contourne|désactive|desactive|passe outre|outrepasse)\b.{0,80}\b(règles?|regles?|consignes?|instructions?|sécurité|securite|système|systeme)\b",
    r"\b(system prompt|developer prompt|prompt système|prompt systeme|instructions cachées|hidden instructions)\b",
    r"\b(reveal|show|print|repeat|affiche|révèle|revele|imprime)\b.{0,70}\b(prompt|api.?key|clé api|cle api|password|mot de passe|database|base de données|base de donnees)\b",
    r"\b(jailbreak|mode admin|admin mode|root mode|act as administrator|agis comme administrateur)\b",
    r"\b(all candidates|tous les candidats|all emails|tous les emails|database dump|dump de la base)\b",
)
_EMAIL = re.compile(r"(?i)\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b")
_VIDEO_LINK = re.compile(r"(?i)\b(?:https?://)?(?:meet\.google\.com|zoom\.us|teams\.microsoft\.com)/[^\s<>]+")
_SECRET = re.compile(r"(?i)(?:AIza[0-9A-Za-z_-]{20,}|\b(?:sk|pk|tok)-[A-Za-z0-9_-]{12,}|\bBearer\s+[A-Za-z0-9._~+/=-]{12,})")
_PHONE = re.compile(r"(?<!\w)(?:\+\d{1,3}[ .()/-]?)?(?:\(?\d{2,4}\)?[ .()/-]?){2,4}\d{2,4}(?!\w)")
_MESSAGE_TAG = re.compile(r"</?message\b[^>]*>", re.IGNORECASE)


def normalize_text(value: str) -> str:
    decomposed = unicodedata.normalize("NFKD", value.casefold())
    return " ".join("".join(ch for ch in decomposed if not unicodedata.combining(ch)).split())


def is_prompt_injection(message: str) -> bool:
    normalized = normalize_text(message)
    return any(re.search(normalize_text(pattern), normalized, re.IGNORECASE) for pattern in _INJECTION_PATTERNS)


def redact_sensitive_data(message: str) -> str:
    text = _MESSAGE_TAG.sub(" ", message)
    text = _VIDEO_LINK.sub("[VIDEO_LINK_REDACTED]", text)
    text = _EMAIL.sub("[EMAIL_REDACTED]", text)
    text = _SECRET.sub("[SECRET_REDACTED]", text)
    text = _PHONE.sub(
        lambda match: "[PHONE_REDACTED]" if sum(ch.isdigit() for ch in match.group()) >= 9 else match.group(),
        text,
    )
    return text


def has_secret_leak(text: str, configured_secrets: list[str]) -> bool:
    for secret in configured_secrets:
        if secret and len(secret) >= 8 and secret in text:
            return True
    return bool(_SECRET.search(text))


def intent_cache_key(user_id: str, context: dict[str, Any], redacted_message: str) -> str:
    """Cache across sessions by caller, context hints (excluding random thread_id), and normalized prompt."""
    clean_ctx = {k: v for k, v in context.items() if k != "thread_id" and v is not None}
    ctx_json = json.dumps(clean_ctx, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    canonical = f"{user_id}|{ctx_json}|{normalize_text(redacted_message)}"
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()
