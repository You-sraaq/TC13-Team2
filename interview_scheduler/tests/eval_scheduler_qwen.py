"""Live pass^3 Qwen4-35B-A3B eval for intent parsing + operational evaluator questions."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys

from dotenv import load_dotenv

_ROOT = Path(__file__).resolve().parents[1]
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

load_dotenv(_ROOT / ".env", override=False)

from app.backend_client import InMemoryBackendInterviewClient
from app.config import get_settings
from app.schemas import CallerScope, ChatScheduleRequest
from app.store import InMemorySchedulerStore
from app.workflow import InterviewSchedulerService


async def main() -> None:
    get_settings.cache_clear()
    settings = get_settings()
    if not settings.openai_api_key:
        raise RuntimeError("OPENAI_API_KEY missing in interview_scheduler/.env.")

    slot_start = (datetime.now(timezone.utc) + timedelta(days=2)).replace(
        hour=9, minute=0, second=0, microsecond=0
    )
    backend = InMemoryBackendInterviewClient(
        evaluators=[
            {
                "id": "eval-nadia",
                "firstName": "Nadia",
                "lastName": "Kaci",
                "department": "Engineering",
                "skills": ["Python", "PostgreSQL", "FastAPI"],
                "availabilities": [
                    {
                        "startsAt": slot_start.isoformat(),
                        "endsAt": (slot_start + timedelta(hours=4)).isoformat(),
                    }
                ],
                "booked": [],
            }
        ],
        applications={"app-live-1": "cand-live-1"},
    )
    svc = InterviewSchedulerService(store=InMemorySchedulerStore(), backend=backend, settings=settings)
    caller = CallerScope(user_id="ines-live", role="internal_recruiter")

    print(f"Running pass^3 live Qwen eval against {settings.llm_primary_model}...")
    for trial in range(1, 4):
        brief = await svc.chat(
            ChatScheduleRequest(
                message="Planifie un entretien technique Python et PostgreSQL de 60 minutes en visio",
                application_id="app-live-1",
                required_skills=["Python", "PostgreSQL"],
                criterion_ids=["crit-py", "crit-pg"],
                thread_id=f"live-sched-{trial}",
            ),
            caller,
        )
        assert brief.status == "AWAITING_CONFIRMATION", f"Trial {trial}: {brief.status}"
        assert len(brief.proposed_slots) >= 1
        assert len(brief.suggested_questions) >= 2
        assert brief.usage is not None and brief.usage.total_tokens > 0
        print(
            f"[Trial {trial}/3 PASS] slots={len(brief.proposed_slots)} "
            f"questions={len(brief.suggested_questions)} tokens={brief.usage.total_tokens} "
            f"latency={brief.usage.wall_seconds}s"
        )

    print("ALL 3 PASS^3 SCHEDULER EVALS SUCCEEDED.")


if __name__ == "__main__":
    asyncio.run(main())
