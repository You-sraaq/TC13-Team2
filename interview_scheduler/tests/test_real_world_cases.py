from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys
import unittest

from fastapi.testclient import TestClient
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage
from langchain_core.outputs import ChatResult

_ROOT = Path(__file__).resolve().parents[1]
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from app.backend_client import InMemoryBackendInterviewClient
from app.config import Settings, get_settings
from app.main import create_app
from app.schemas import (
    CallerScope,
    ChatScheduleRequest,
    ConfirmScheduleRequest,
    InterviewQuestionsLLM,
    ProposeScheduleRequest,
    SchedulerIntentLLM,
)
from app.store import InMemorySchedulerStore
from app.workflow import InterviewSchedulerService


class _RealisticQwenStub(BaseChatModel):
    seen_prompts: list[str] = []

    @property
    def _llm_type(self) -> str:
        return "realistic-stub"

    def _generate(self, messages, stop=None, run_manager=None, **kwargs) -> ChatResult:
        raise NotImplementedError

    def with_structured_output(self, schema, *, include_raw: bool = False, **kwargs):
        llm = self

        class _Runner:
            async def ainvoke(self, messages):
                llm.seen_prompts.append(str(messages[-1].content))
                if schema is InterviewQuestionsLLM:
                    payload = (
                        '{"questions": ['
                        '"Describe how you debugged a slow PostgreSQL join or lock in production.", '
                        '"How do you validate FastAPI payloads and prevent double submissions?", '
                        '"Walk through a messy stakeholder disagreement and how you resolved it."'
                        "]}"
                    )
                else:
                    target_date = (datetime.now(timezone.utc) + timedelta(days=3)).date().isoformat()
                    payload = (
                        '{"action": "schedule", "interview_type": "TECHNICAL", '
                        '"required_skills": ["Python", "PostgreSQL"], '
                        f'"preferred_date": "{target_date}", "preferred_time": "10:30:00", '
                        '"duration_minutes": 60, "place": "Visio"}'
                    )
                raw = AIMessage(
                    content=payload,
                    usage_metadata={"input_tokens": 160, "output_tokens": 70, "total_tokens": 230},
                )
                parsed = schema.model_validate_json(payload)
                return {"raw": raw, "parsed": parsed, "parsing_error": None} if include_raw else parsed

        return _Runner()


def _day(days_ahead: int, hour: int, minute: int = 0) -> datetime:
    return (datetime.now(timezone.utc) + timedelta(days=days_ahead)).replace(
        hour=hour, minute=minute, second=0, microsecond=0
    )


class RealWorldDoxaScenariosTests(unittest.IsolatedAsyncioTestCase):
    async def test_franglais_chat_with_pii_video_link_and_redaction(self) -> None:
        backend = InMemoryBackendInterviewClient(
            evaluators=[
                {
                    "id": "eval-nadia",
                    "firstName": "Nadia",
                    "lastName": "Kaci",
                    "skills": ["Python", "PostgreSQL", "FastAPI"],
                    "availabilities": [
                        {"startsAt": _day(3, 9, 0).isoformat(), "endsAt": _day(3, 14, 0).isoformat()}
                    ],
                    "booked": [],
                }
            ],
            applications={"app-amine-rw": "cand-amine-rw"},
        )
        llm = _RealisticQwenStub(seen_prompts=[])
        svc = InterviewSchedulerService(
            store=InMemorySchedulerStore(), backend=backend, llm_factory=lambda: llm
        )
        ines = CallerScope(user_id="ines", role="internal_recruiter")

        messy_chat = (
            "Salam stp planifie un entretien technique Python/SQL pour Amine "
            "(amine.bensaid@gmail.com, tel +213 550 12 34 56) "
            "vers 10:30 sur https://meet.google.com/abc-defg-hij en visio"
        )
        brief = await svc.chat(
            ChatScheduleRequest(
                message=messy_chat,
                application_id="app-amine-rw",
                required_skills=["Python", "PostgreSQL"],
                criterion_ids=["crit-py", "crit-sql"],
                thread_id="rw-franglais-1",
            ),
            ines,
        )
        self.assertEqual(brief.status, "AWAITING_CONFIRMATION")
        self.assertTrue(brief.awaiting_confirmation)
        # Ensure PII & Meet link never reached the LLM prompt
        intent_prompt = llm.seen_prompts[0]
        self.assertNotIn("amine.bensaid@gmail.com", intent_prompt)
        self.assertNotIn("550 12 34 56", intent_prompt)
        self.assertNotIn("meet.google.com", intent_prompt)
        self.assertIn("[EMAIL_REDACTED]", intent_prompt)
        self.assertIn("[PHONE_REDACTED]", intent_prompt)
        self.assertIn("[VIDEO_LINK_REDACTED]", intent_prompt)
        self.assertEqual(len(brief.suggested_questions), 3)

    async def test_primary_evaluator_fully_booked_falls_back_to_backup_evaluator(self) -> None:
        # Nadia matches Python+PostgreSQL (higher rank), but her only window is already booked!
        # Karim matches Python and IS free on day+4.
        backend = InMemoryBackendInterviewClient(
            evaluators=[
                {
                    "id": "eval-nadia",
                    "firstName": "Nadia",
                    "lastName": "Kaci",
                    "skills": ["Python", "PostgreSQL"],
                    "availabilities": [
                        {"startsAt": _day(2, 9, 0).isoformat(), "endsAt": _day(2, 10, 0).isoformat()}
                    ],
                    "booked": [
                        {"startsAt": _day(2, 9, 0).isoformat(), "endsAt": _day(2, 10, 0).isoformat()}
                    ],
                },
                {
                    "id": "eval-karim",
                    "firstName": "Karim",
                    "lastName": "Touati",
                    "skills": ["Python", "Docker"],
                    "availabilities": [
                        {"startsAt": _day(4, 10, 0).isoformat(), "endsAt": _day(4, 13, 0).isoformat()}
                    ],
                    "booked": [],
                },
            ],
            interviews=[
                {
                    "id": "existing-1",
                    "applicationId": "app-other",
                    "startsAt": _day(2, 9, 0).isoformat(),
                    "endsAt": _day(2, 10, 0).isoformat(),
                    "status": "CONFIRMED",
                    "assignments": [{"evaluatorId": "eval-nadia", "withdrawnAt": None}],
                }
            ],
            applications={"app-other": "cand-other", "app-new": "cand-new"},
        )
        svc = InterviewSchedulerService(
            store=InMemorySchedulerStore(),
            backend=backend,
            llm_factory=lambda: _RealisticQwenStub(seen_prompts=[]),
        )
        coord = CallerScope(user_id="coord-1", role="internal_evaluator")

        brief = await svc.propose(
            ProposeScheduleRequest(
                action="schedule",
                application_id="app-new",
                required_skills=["Python", "PostgreSQL"],
                criterion_ids=["c1"],
                thread_id="rw-fallback-eval",
            ),
            coord,
        )
        self.assertEqual(brief.status, "AWAITING_CONFIRMATION")
        self.assertEqual(brief.evaluator_ids, ["eval-karim"])
        self.assertTrue(len(brief.proposed_slots) >= 1)

    async def test_manual_exception_override_allowed_only_when_explicitly_requested(self) -> None:
        backend = InMemoryBackendInterviewClient(
            evaluators=[
                {
                    "id": "eval-1",
                    "firstName": "Nadia",
                    "lastName": "Kaci",
                    "skills": ["Python"],
                    "availabilities": [
                        {"startsAt": _day(5, 9, 0).isoformat(), "endsAt": _day(5, 15, 0).isoformat()}
                    ],
                    "booked": [],
                }
            ],
            applications={"app-exc": "cand-exc"},
        )
        store = InMemorySchedulerStore()
        # Candidate already refused 1st AND 2nd chance (1 reschedule already recorded)
        await store.record_candidate_refusal("app-exc", "TECHNICAL", _day(2, 9, 0).isoformat())
        backend.interviews["apt-exc"] = {
            "id": "apt-exc",
            "applicationId": "app-exc",
            "type": "TECHNICAL",
            "startsAt": _day(5, 9, 0).isoformat(),
            "endsAt": _day(5, 10, 0).isoformat(),
            "status": "PROPOSED",
            "assignments": [{"evaluatorId": "eval-1", "criterionIds": ["c1"], "withdrawnAt": None}],
        }

        svc = InterviewSchedulerService(
            store=store, backend=backend, llm_factory=lambda: _RealisticQwenStub(seen_prompts=[])
        )
        ines = CallerScope(user_id="ines", role="internal_recruiter")

        # Default behavior: blocked cleanly (CHANCES_EXHAUSTED)
        blocked = await svc.propose(
            ProposeScheduleRequest(
                action="candidate_refusal",
                application_id="app-exc",
                interview_id="apt-exc",
                required_skills=["Python"],
                thread_id="rw-exc-blocked",
            ),
            ines,
        )
        self.assertEqual(blocked.status, "CHANCES_EXHAUSTED")
        self.assertEqual(blocked.candidate_chances_remaining, 0)

        # Explicit HR override (e.g. documented hospitalization): allow_manual_exception=True
        overridden = await svc.propose(
            ProposeScheduleRequest(
                action="candidate_refusal",
                application_id="app-exc",
                interview_id="apt-exc",
                required_skills=["Python"],
                allow_manual_exception=True,
                reason="Candidate provided medical certificate; DRH granted exception.",
                thread_id="rw-exc-allowed",
            ),
            CallerScope(user_id="samira", role="hr_director"),
        )
        self.assertEqual(overridden.status, "AWAITING_CONFIRMATION")
        self.assertTrue(overridden.awaiting_confirmation)

    def test_http_end_to_end_real_world_refusal_and_filtered_backup_evaluator(self) -> None:
        # Nadia has ONLY 1 slot (which gets refused); Karim has slots on day+4.
        # Verifies filtered top_slots fallback picks Karim automatically over HTTP!
        slot_nadia_start = _day(2, 9, 0)
        backend = InMemoryBackendInterviewClient(
            evaluators=[
                {
                    "id": "eval-nadia",
                    "firstName": "Nadia",
                    "lastName": "Kaci",
                    "skills": ["Python", "PostgreSQL"],
                    "availabilities": [
                        {"startsAt": slot_nadia_start.isoformat(), "endsAt": (slot_nadia_start + timedelta(hours=1)).isoformat()}
                    ],
                    "booked": [],
                },
                {
                    "id": "eval-karim",
                    "firstName": "Karim",
                    "lastName": "Touati",
                    "skills": ["Python"],
                    "availabilities": [
                        {"startsAt": _day(4, 9, 0).isoformat(), "endsAt": _day(4, 13, 0).isoformat()}
                    ],
                    "booked": [],
                },
            ],
            applications={"app-http-rw": "cand-http-rw"},
        )
        store = InMemorySchedulerStore()
        svc = InterviewSchedulerService(
            store=store, backend=backend, llm_factory=lambda: _RealisticQwenStub(seen_prompts=[])
        )
        app = create_app(store=store, backend=backend, service=svc)
        mock_settings = Settings(allow_mock_scope=True)
        app.dependency_overrides[get_settings] = lambda: mock_settings
        recruiter_headers = {"X-Mock-User-Id": "ines", "X-Mock-Role": "internal_recruiter"}
        coord_headers = {"X-Mock-User-Id": "coord-1", "X-Mock-Role": "internal_evaluator"}

        try:
            with TestClient(app) as client:
                # 1. Book chance 1 with Nadia (Recruiter proposes, Coordinator confirms to Backend)
                r_prop = client.post(
                    "/scheduler/chat",
                    json={
                        "message": "Planifie Python/PostgreSQL en visio",
                        "application_id": "app-http-rw",
                        "required_skills": ["Python", "PostgreSQL"],
                        "criterion_ids": ["crit-py"],
                        "thread_id": "http-rw-1",
                    },
                    headers=recruiter_headers,
                )
                self.assertEqual(r_prop.status_code, 200)
                self.assertEqual(r_prop.json()["evaluator_ids"], ["eval-nadia"])

                r_conf1 = client.post(
                    "/scheduler/http-rw-1/confirm",
                    json={"decision": "approve", "selected_rank": 1},
                    headers=coord_headers,
                )
                self.assertEqual(r_conf1.status_code, 200)
                interview_id = r_conf1.json()["interview_id"]
                self.assertEqual(backend.interviews[interview_id]["status"], "PROPOSED")

                # 2. Candidate refuses -> Nadia's only slot is excluded -> falls back to Karim!
                r_ref1 = client.post(
                    "/scheduler/propose",
                    json={
                        "action": "candidate_refusal",
                        "application_id": "app-http-rw",
                        "interview_id": interview_id,
                        "required_skills": ["Python", "PostgreSQL"],
                        "criterion_ids": ["crit-py"],
                        "reason": "Exam conflict",
                        "thread_id": "http-rw-ref1",
                    },
                    headers=recruiter_headers,
                )
                self.assertEqual(r_ref1.status_code, 200)
                self.assertEqual(r_ref1.json()["status"], "AWAITING_CONFIRMATION")
                self.assertEqual(r_ref1.json()["evaluator_ids"], ["eval-karim"])

                r_conf2 = client.post(
                    "/scheduler/http-rw-ref1/confirm",
                    json={"decision": "approve", "selected_rank": 1},
                    headers=coord_headers,
                )
                self.assertEqual(r_conf2.status_code, 200)
                self.assertEqual(r_conf2.json()["candidate_reschedules_used"], 1)
                self.assertEqual(backend.interviews[interview_id]["status"], "PROPOSED")
                self.assertEqual(len(backend.interviews[interview_id]["suggestedQuestions"]), 3)

                # 3. Second refusal -> CHANCES_EXHAUSTED
                r_ref2 = client.post(
                    "/scheduler/propose",
                    json={
                        "action": "candidate_refusal",
                        "application_id": "app-http-rw",
                        "interview_id": interview_id,
                        "required_skills": ["Python"],
                        "thread_id": "http-rw-ref2",
                    },
                    headers=recruiter_headers,
                )
                self.assertEqual(r_ref2.status_code, 200)
                self.assertEqual(r_ref2.json()["status"], "CHANCES_EXHAUSTED")
                self.assertEqual(r_ref2.json()["candidate_chances_remaining"], 0)
        finally:
            app.dependency_overrides.clear()


if __name__ == "__main__":
    unittest.main()
