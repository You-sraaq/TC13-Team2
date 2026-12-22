from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
import random
from typing import Any, Literal, Protocol
import uuid

import httpx


BackendErrorKind = Literal["transient", "conflict", "client", "fatal"]


def classify_backend_error(error_or_status: Exception | int) -> BackendErrorKind:
    """Classify Backend HTTP/network failures before deciding whether to retry."""
    if isinstance(error_or_status, int):
        status = error_or_status
    elif isinstance(error_or_status, BackendAPIError):
        status = error_or_status.status_code
    elif isinstance(error_or_status, (httpx.TimeoutException, httpx.ConnectError)):
        return "transient"
    else:
        return "fatal"

    if status in (429, 502, 503, 504):
        return "transient"
    if status == 409:
        return "conflict"
    if 400 <= status < 500:
        return "client"
    return "fatal"


class BackendAPIError(RuntimeError):
    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code


class BackendInterviewClientProtocol(Protocol):
    async def list_evaluators(
        self, bearer_token: str | None, skill: str | None = None
    ) -> list[dict[str, Any]]: ...

    async def get_common_slots(
        self,
        bearer_token: str | None,
        evaluator_ids: list[str],
        application_id: str | None,
        duration_minutes: int,
        from_dt: datetime | None = None,
        to_dt: datetime | None = None,
        limit: int = 20,
    ) -> list[dict[str, Any]]: ...

    async def list_interviews(
        self,
        bearer_token: str | None,
        application_id: str | None = None,
        status: str | None = None,
    ) -> list[dict[str, Any]]: ...

    async def get_interview(
        self, bearer_token: str | None, interview_id: str
    ) -> dict[str, Any] | None: ...

    async def create_interview(
        self, bearer_token: str | None, payload: dict[str, Any]
    ) -> dict[str, Any]: ...

    async def record_candidate_reply(
        self,
        bearer_token: str | None,
        interview_id: str,
        reply: str,
        note: str | None = None,
    ) -> dict[str, Any]: ...

    async def reschedule_interview(
        self, bearer_token: str | None, interview_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]: ...

    async def update_interview(
        self, bearer_token: str | None, interview_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]: ...

    async def cancel_interview(
        self, bearer_token: str | None, interview_id: str, reason: str
    ) -> dict[str, Any]: ...


class HttpBackendInterviewClient:
    """Async REST client aligned with Doxa Node/Prisma Backend /api/evaluators and /api/interviews."""

    def __init__(self, backend_base_url: str) -> None:
        self._base = backend_base_url.rstrip("/")

    @staticmethod
    def _headers(bearer_token: str | None) -> dict[str, str]:
        headers = {"Content-Type": "application/json"}
        if bearer_token:
            headers["Authorization"] = (
                bearer_token if bearer_token.lower().startswith("bearer ") else f"Bearer {bearer_token}"
            )
        return headers

    async def _request(
        self,
        method: str,
        path: str,
        bearer_token: str | None,
        *,
        params: dict[str, Any] | None = None,
        json_body: dict[str, Any] | None = None,
    ) -> Any:
        url = f"{self._base}{path}"
        is_safe_read = method.upper() == "GET"
        max_attempts = 3 if is_safe_read else 1

        for attempt in range(max_attempts):
            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    resp = await client.request(
                        method,
                        url,
                        headers=self._headers(bearer_token),
                        params={k: v for k, v in (params or {}).items() if v is not None},
                        json=json_body,
                    )
            except (httpx.TimeoutException, httpx.ConnectError) as exc:
                if is_safe_read and attempt < max_attempts - 1:
                    await asyncio.sleep((0.25 * (2**attempt)) + random.uniform(0.05, 0.15))
                    continue
                raise BackendAPIError(503, f"Backend unavailable: {exc}") from exc

            if resp.status_code >= 400:
                if is_safe_read and classify_backend_error(resp.status_code) == "transient" and attempt < max_attempts - 1:
                    await asyncio.sleep((0.25 * (2**attempt)) + random.uniform(0.05, 0.15))
                    continue
                try:
                    err_payload = resp.json()
                    detail = err_payload.get("message") or err_payload.get("detail") or resp.text
                except Exception:
                    detail = resp.text
                raise BackendAPIError(resp.status_code, str(detail))
            if not resp.content:
                return {}
            return resp.json()

        raise BackendAPIError(503, "Backend request failed after retries.")

    async def list_evaluators(
        self, bearer_token: str | None, skill: str | None = None
    ) -> list[dict[str, Any]]:
        payload = await self._request(
            "GET", "/api/evaluators", bearer_token, params={"skill": skill}
        )
        return list(payload.get("data", [])) if isinstance(payload, dict) else []

    async def get_common_slots(
        self,
        bearer_token: str | None,
        evaluator_ids: list[str],
        application_id: str | None,
        duration_minutes: int,
        from_dt: datetime | None = None,
        to_dt: datetime | None = None,
        limit: int = 20,
    ) -> list[dict[str, Any]]:
        payload = await self._request(
            "GET",
            "/api/evaluators/slots",
            bearer_token,
            params={
                "evaluatorIds": ",".join(evaluator_ids),
                "applicationId": application_id,
                "durationMinutes": duration_minutes,
                "from": from_dt.isoformat() if from_dt else None,
                "to": to_dt.isoformat() if to_dt else None,
                "limit": limit,
            },
        )
        return list(payload.get("data", [])) if isinstance(payload, dict) else []

    async def list_interviews(
        self,
        bearer_token: str | None,
        application_id: str | None = None,
        status: str | None = None,
    ) -> list[dict[str, Any]]:
        payload = await self._request(
            "GET",
            "/api/interviews",
            bearer_token,
            params={"applicationId": application_id, "status": status},
        )
        return list(payload.get("data", [])) if isinstance(payload, dict) else []

    async def get_interview(
        self, bearer_token: str | None, interview_id: str
    ) -> dict[str, Any] | None:
        try:
            payload = await self._request(
                "GET", f"/api/interviews/{interview_id}", bearer_token
            )
            return payload.get("data") if isinstance(payload, dict) else None
        except BackendAPIError as exc:
            if exc.status_code == 404:
                return None
            raise

    async def create_interview(
        self, bearer_token: str | None, payload: dict[str, Any]
    ) -> dict[str, Any]:
        resp = await self._request("POST", "/api/interviews", bearer_token, json_body=payload)
        return resp.get("data", {}) if isinstance(resp, dict) else {}

    async def record_candidate_reply(
        self,
        bearer_token: str | None,
        interview_id: str,
        reply: str,
        note: str | None = None,
    ) -> dict[str, Any]:
        resp = await self._request(
            "POST",
            f"/api/interviews/{interview_id}/candidate-reply",
            bearer_token,
            json_body={"reply": reply, "note": note},
        )
        return resp.get("data", {}) if isinstance(resp, dict) else {}

    async def reschedule_interview(
        self, bearer_token: str | None, interview_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        resp = await self._request(
            "POST",
            f"/api/interviews/{interview_id}/reschedule",
            bearer_token,
            json_body=payload,
        )
        return resp.get("data", {}) if isinstance(resp, dict) else {}

    async def update_interview(
        self, bearer_token: str | None, interview_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        resp = await self._request(
            "PATCH",
            f"/api/interviews/{interview_id}",
            bearer_token,
            json_body=payload,
        )
        return resp.get("data", {}) if isinstance(resp, dict) else {}

    async def cancel_interview(
        self, bearer_token: str | None, interview_id: str, reason: str
    ) -> dict[str, Any]:
        resp = await self._request(
            "POST",
            f"/api/interviews/{interview_id}/cancel",
            bearer_token,
            json_body={"reason": reason},
        )
        return resp.get("data", {}) if isinstance(resp, dict) else {}


def _parse_dt(val: datetime | str) -> datetime:
    if isinstance(val, datetime):
        return val.astimezone(timezone.utc)
    return datetime.fromisoformat(val.replace("Z", "+00:00")).astimezone(timezone.utc)


def _merge_windows(windows: list[dict[str, Any]]) -> list[tuple[datetime, datetime]]:
    ordered = sorted(
        ((_parse_dt(w["startsAt"]), _parse_dt(w["endsAt"])) for w in windows),
        key=lambda x: x[0],
    )
    merged: list[list[datetime]] = []
    for s, e in ordered:
        if merged and s <= merged[-1][1]:
            if e > merged[-1][1]:
                merged[-1][1] = e
        else:
            merged.append([s, e])
    return [(s, e) for s, e in merged]


class InMemoryBackendInterviewClient:
    """Offline Backend simulator mirroring Doxa Node/Prisma scheduling semantics for tests."""

    def __init__(
        self,
        evaluators: list[dict[str, Any]] | None = None,
        interviews: list[dict[str, Any]] | None = None,
        applications: dict[str, str] | None = None,
    ) -> None:
        self.evaluators: list[dict[str, Any]] = list(evaluators or [])
        self.interviews: dict[str, dict[str, Any]] = {
            row["id"]: dict(row) for row in (interviews or [])
        }
        # Map applicationId -> candidateId
        self.applications: dict[str, str] = dict(applications or {})

    async def list_evaluators(
        self, bearer_token: str | None, skill: str | None = None
    ) -> list[dict[str, Any]]:
        del bearer_token
        wanted = skill.lower() if skill else None
        out = []
        for ev in self.evaluators:
            skills = ev.get("skills", [])
            if wanted and not any(wanted in s.lower() for s in skills):
                continue
            out.append(dict(ev))
        return out

    async def get_common_slots(
        self,
        bearer_token: str | None,
        evaluator_ids: list[str],
        application_id: str | None,
        duration_minutes: int,
        from_dt: datetime | None = None,
        to_dt: datetime | None = None,
        limit: int = 20,
    ) -> list[dict[str, Any]]:
        del bearer_token
        selected = [ev for ev in self.evaluators if ev["id"] in set(evaluator_ids)]
        if len(selected) != len(set(evaluator_ids)):
            raise BackendAPIError(404, "Evaluator not found.")

        start_floor = _parse_dt(from_dt) if from_dt else datetime.now(timezone.utc)
        end_ceil = _parse_dt(to_dt) if to_dt else (start_floor + timedelta(days=30))
        candidate_id = self.applications.get(application_id or "")

        busy: list[tuple[datetime, datetime]] = []
        for row in self.interviews.values():
            if row.get("status") not in {"PROPOSED", "CONFIRMED", "COMPLETED"}:
                continue
            row_eval_ids = {
                str(a.get("evaluatorId") or (a.get("evaluator") or {}).get("id") or "")
                for a in row.get("assignments", [])
                if a.get("withdrawnAt") is None
            }
            same_eval = bool(row_eval_ids & set(evaluator_ids))
            row_app_id = str(row.get("applicationId") or (row.get("application") or {}).get("id") or "")
            same_cand = (
                candidate_id is not None
                and self.applications.get(row_app_id) == candidate_id
            )
            if same_eval or same_cand:
                busy.append((_parse_dt(row["startsAt"]), _parse_dt(row["endsAt"])))

        calendars = [_merge_windows(ev.get("availabilities", [])) for ev in selected]
        if not calendars or not calendars[0]:
            return []

        duration = timedelta(minutes=duration_minutes)
        step = timedelta(minutes=15)
        slots: list[dict[str, Any]] = []
        for win_start, win_end in calendars[0]:
            cursor_limit = min(win_end, end_ceil) - duration
            cursor = max(win_start, start_floor)
            # Align up to 15-minute step cleanly
            rem = (cursor.minute * 60 + cursor.second) % 900
            if rem:
                cursor = cursor + timedelta(seconds=900 - rem)
            cursor = cursor.replace(second=0, microsecond=0)
            while cursor <= cursor_limit and len(slots) < limit:
                until = cursor + duration
                everyone_free = all(
                    any(s <= cursor and e >= until for s, e in cal) for cal in calendars
                )
                no_clash = not any(bs < until and be > cursor for bs, be in busy)
                if everyone_free and no_clash:
                    slots.append({"startsAt": cursor.isoformat(), "endsAt": until.isoformat()})
                cursor += step
        return slots

    async def list_interviews(
        self,
        bearer_token: str | None,
        application_id: str | None = None,
        status: str | None = None,
    ) -> list[dict[str, Any]]:
        del bearer_token
        rows = list(self.interviews.values())
        if application_id:
            rows = [
                r
                for r in rows
                if (r.get("applicationId") or (r.get("application") or {}).get("id")) == application_id
            ]
        if status:
            rows = [r for r in rows if r.get("status") == status]
        return rows

    async def get_interview(
        self, bearer_token: str | None, interview_id: str
    ) -> dict[str, Any] | None:
        del bearer_token
        row = self.interviews.get(interview_id)
        return dict(row) if row else None

    async def create_interview(
        self, bearer_token: str | None, payload: dict[str, Any]
    ) -> dict[str, Any]:
        del bearer_token
        starts = _parse_dt(payload["startsAt"])
        ends = starts + timedelta(minutes=int(payload["durationMinutes"]))
        eval_ids = [item["evaluatorId"] for item in payload["evaluators"]]

        # Mirror Backend conflict protection (candidate + evaluators)
        slots = await self.get_common_slots(
            None,
            evaluator_ids=eval_ids,
            application_id=payload["applicationId"],
            duration_minutes=int(payload["durationMinutes"]),
            from_dt=starts,
            to_dt=ends,
            limit=5,
        )
        if not payload.get("ignoreAvailability") and not any(
            _parse_dt(s["startsAt"]) == starts for s in slots
        ):
            raise BackendAPIError(409, "Slot outside availability or conflicts with existing interview.")

        interview_id = str(uuid.uuid4())
        created = {
            "id": interview_id,
            "application": {"id": payload["applicationId"]},
            "type": payload["type"],
            "startsAt": starts.isoformat(),
            "endsAt": ends.isoformat(),
            "place": payload["place"],
            "preparation": payload.get("preparation"),
            "suggestedQuestions": list(payload.get("suggestedQuestions", [])),
            "status": "PROPOSED",
            "assignments": [
                {
                    "evaluator": {"id": item["evaluatorId"]},
                    "criteria": [{"id": cid} for cid in item["criterionIds"]],
                    "withdrawnAt": None,
                }
                for item in payload["evaluators"]
            ],
        }
        self.interviews[interview_id] = created
        return dict(created)

    async def record_candidate_reply(
        self,
        bearer_token: str | None,
        interview_id: str,
        reply: str,
        note: str | None = None,
    ) -> dict[str, Any]:
        del bearer_token, note
        row = self.interviews.get(interview_id)
        if not row:
            raise BackendAPIError(404, "Interview not found.")
        row["status"] = "CONFIRMED" if reply == "CONFIRMED" else "TO_RESCHEDULE"
        return dict(row)

    async def reschedule_interview(
        self, bearer_token: str | None, interview_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        del bearer_token
        allowed = {"startsAt", "durationMinutes", "place", "evaluators", "reason", "ignoreAvailability"}
        extra = set(payload.keys()) - allowed
        if extra:
            raise BackendAPIError(400, f"Unrecognized keys in reschedule payload: {sorted(extra)}")
        row = self.interviews.get(interview_id)
        if not row:
            raise BackendAPIError(404, "Interview not found.")
        starts = _parse_dt(payload["startsAt"])
        duration_mins = int(payload.get("durationMinutes") or 60)
        ends = starts + timedelta(minutes=duration_mins)
        evals = payload.get("evaluators") or [
            {
                "evaluatorId": a.get("evaluatorId") or (a.get("evaluator") or {}).get("id"),
                "criterionIds": a.get("criterionIds") or [c["id"] for c in a.get("criteria", [])],
            }
            for a in row.get("assignments", [])
        ]

        # Temporarily mark TO_RESCHEDULE so current slot doesn't block itself
        prev_status = row["status"]
        row["status"] = "TO_RESCHEDULE"
        eval_ids = [e["evaluatorId"] for e in evals]
        app_id = str(row.get("applicationId") or (row.get("application") or {}).get("id") or "")
        slots = await self.get_common_slots(
            None,
            evaluator_ids=eval_ids,
            application_id=app_id,
            duration_minutes=duration_mins,
            from_dt=starts,
            to_dt=ends,
            limit=5,
        )
        if not payload.get("ignoreAvailability") and not any(
            _parse_dt(s["startsAt"]) == starts for s in slots
        ):
            row["status"] = prev_status
            raise BackendAPIError(409, "New slot unavailable or conflicts.")

        row["startsAt"] = starts.isoformat()
        row["endsAt"] = ends.isoformat()
        if payload.get("place"):
            row["place"] = payload["place"]
        row["status"] = "PROPOSED"
        row["assignments"] = [
            {
                "evaluator": {"id": e["evaluatorId"]},
                "criteria": [{"id": cid} for cid in e.get("criterionIds", [])],
                "withdrawnAt": None,
            }
            for e in evals
        ]
        return dict(row)

    async def update_interview(
        self, bearer_token: str | None, interview_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        del bearer_token
        allowed = {"place", "preparation", "suggestedQuestions"}
        extra = set(payload.keys()) - allowed
        if extra:
            raise BackendAPIError(400, f"Unrecognized keys in update payload: {sorted(extra)}")
        row = self.interviews.get(interview_id)
        if not row:
            raise BackendAPIError(404, "Interview not found.")
        for key in ("place", "preparation", "suggestedQuestions"):
            if key in payload:
                row[key] = payload[key]
        return dict(row)

    async def cancel_interview(
        self, bearer_token: str | None, interview_id: str, reason: str
    ) -> dict[str, Any]:
        del bearer_token, reason
        row = self.interviews.get(interview_id)
        if not row:
            raise BackendAPIError(404, "Interview not found.")
        row["status"] = "CANCELLED"
        return dict(row)
