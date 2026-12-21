"""Unified LangChain chat provider supporting OpenAI-compatible (ETIC Qwen4), Google Gemini, and Groq."""

from __future__ import annotations

import json
from typing import Any

from ..instructions import CLARIFICATION_SYSTEM_PROMPT, EXTRACTION_SYSTEM_PROMPT
from ..models import (
    ClarificationPromptInput,
    ExtractionResult,
    LLMProviderError,
    RecruitmentDraft,
    WorkflowStep,
)
from ..resilience import (
    extract_usage,
    invoke_async_with_retry,
    invoke_structured_with_repair,
    is_transient_error,
    wrap_untrusted_input,
)
from ..validators import build_deterministic_question


class LangChainChatProvider:
    """Shared LangChain Provider implementation (retry, 1-time repair, spotlighting, usage)."""

    def __init__(
        self,
        *,
        provider_label: str,
        model: str,
        chat_model: Any,
        timeout_seconds: float,
    ) -> None:
        self.name = f"{provider_label}:{model}"
        self.provider_label = provider_label
        self.timeout_seconds = timeout_seconds
        self.chat_model = chat_model
        self._turn_usage = {
            "prompt_tokens": 0,
            "completion_tokens": 0,
            "total_tokens": 0,
            "model_calls": 0,
        }

    def _record_usage(
        self, prompt_tokens: int, completion_tokens: int, total_tokens: int, model_calls: int
    ) -> None:
        self._turn_usage["prompt_tokens"] += prompt_tokens
        self._turn_usage["completion_tokens"] += completion_tokens
        self._turn_usage["total_tokens"] += total_tokens
        self._turn_usage["model_calls"] += model_calls

    def pop_usage(self) -> dict[str, int]:
        usage = dict(self._turn_usage)
        self._turn_usage = {
            "prompt_tokens": 0,
            "completion_tokens": 0,
            "total_tokens": 0,
            "model_calls": 0,
        }
        return usage

    async def extract_requirements(
        self,
        *,
        user_message: str,
        current_draft: RecruitmentDraft,
        last_assistant_question: str | None,
        current_step: WorkflowStep,
    ) -> ExtractionResult:
        try:
            payload = {
                "currentStep": current_step,
                "lastAssistantQuestion": last_assistant_question,
                "currentDraft": current_draft.to_dict(exclude_none=True),
                "managerMessage": wrap_untrusted_input(user_message),
            }
            result, in_tok, out_tok, tot_tok, calls = await invoke_structured_with_repair(
                self.chat_model,
                ExtractionResult,
                [
                    ("system", EXTRACTION_SYSTEM_PROMPT),
                    ("human", json.dumps(payload, ensure_ascii=False, indent=2)),
                ],
                timeout_seconds=self.timeout_seconds,
            )
            self._record_usage(in_tok, out_tok, tot_tok, calls)
            return result
        except LLMProviderError:
            raise
        except Exception as exc:
            prefix = self.provider_label.upper()
            raise LLMProviderError(
                f"{self.provider_label} extraction failed: {exc}",
                code=f"{prefix}_TIMEOUT" if isinstance(exc, TimeoutError) else f"{prefix}_EXTRACTION_FAILED",
                retryable=is_transient_error(exc),
                cause=exc,
            ) from exc

    async def generate_clarification_question(self, input: ClarificationPromptInput) -> str:
        fallback = build_deterministic_question(input.validation, input.draft)
        try:
            payload = {
                "lastManagerMessage": wrap_untrusted_input(input.last_user_message),
                "nextPriorityField": input.validation.next_priority_field,
                "missingFields": input.validation.missing_fields,
                "ambiguities": [item.model_dump(by_alias=True) for item in input.validation.ambiguities],
                "inconsistencies": [item.model_dump(by_alias=True) for item in input.validation.inconsistencies],
                "suggestedQuestion": fallback,
                "alreadyAskedQuestions": input.asked_questions[-6:],
            }
            msgs = [
                ("system", CLARIFICATION_SYSTEM_PROMPT),
                (
                    "human",
                    "Reformule de manière naturelle et concise la prochaine question UNIQUE sans inventer d'information :\n"
                    + json.dumps(payload, ensure_ascii=False, indent=2),
                ),
            ]
            response = await invoke_async_with_retry(
                lambda: self.chat_model.ainvoke(msgs),
                timeout_seconds=self.timeout_seconds,
            )
            in_tok, out_tok, tot_tok = extract_usage(response)
            self._record_usage(in_tok, out_tok, tot_tok, 1)

            content = getattr(response, "content", "")
            if isinstance(content, str) and content.strip():
                return content.strip()
            if isinstance(content, list):
                text = " ".join(
                    str(part.get("text", "")) if isinstance(part, dict) else str(part)
                    for part in content
                ).strip()
                return text or fallback
            return fallback
        except LLMProviderError:
            raise
        except Exception as exc:
            prefix = self.provider_label.upper()
            raise LLMProviderError(
                f"{self.provider_label} clarification failed: {exc}",
                code=f"{prefix}_TIMEOUT" if isinstance(exc, TimeoutError) else f"{prefix}_CLARIFICATION_FAILED",
                retryable=is_transient_error(exc),
                cause=exc,
            ) from exc
