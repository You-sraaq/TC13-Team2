from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
import logging
from typing import Any, Protocol
import uuid

import httpx

from app.config import Settings

logger = logging.getLogger("doxa.orchestrator.gateway")


class GatewayAPIError(RuntimeError):
    def __init__(self, service: str, status_code: int, message: str) -> None:
        super().__init__(f"[{service} HTTP {status_code}] {message}")
        self.service = service
        self.status_code = status_code


class PlatformGatewayProtocol(Protocol):
    async def get_offer_context(
        self, bearer_token: str | None, offer_id: str
    ) -> dict[str, Any]: ...

    async def get_evaluation_grid(
        self, bearer_token: str | None, request_id: str
    ) -> dict[str, Any]: ...

    async def list_shortlisted_candidates(
        self, bearer_token: str | None, offer_id: str
    ) -> list[dict[str, Any]]: ...

    async def inspect_candidate_rag_evidence(
        self,
        bearer_token: str | None,
        *,
        offer_id: str,
        application_id: str,
        skills: list[str],
    ) -> dict[str, Any]: ...

    async def list_evaluators(
        self, bearer_token: str | None, skill: str | None = None
    ) -> list[dict[str, Any]]: ...

    async def get_common_slots(
        self,
        bearer_token: str | None,
        *,
        evaluator_ids: list[str],
        application_id: str | None,
        duration_minutes: int,
        preferred_date: str | None = None,
    ) -> list[dict[str, Any]]: ...

    async def book_interview(
        self, bearer_token: str | None, payload: dict[str, Any]
    ) -> dict[str, Any]: ...

    async def run_rag_filter(
        self, bearer_token: str | None, payload: dict[str, Any]
    ) -> dict[str, Any]: ...

    async def run_calm_mediator(
        self, bearer_token: str | None, payload: dict[str, Any]
    ) -> dict[str, Any]: ...

    async def get_manager_requirements(
        self, bearer_token: str | None, request_id: str
    ) -> dict[str, Any]: ...


async def _http_json(
    method: str,
    url: str,
    *,
    service: str,
    bearer_token: str | None = None,
    json_body: dict[str, Any] | None = None,
    params: dict[str, Any] | None = None,
    timeout: float = 15.0,
) -> dict[str, Any]:
    headers: dict[str, str] = {"Content-Type": "application/json"}
    if bearer_token:
        headers["Authorization"] = bearer_token

    for attempt in range(3):
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                resp = await client.request(method, url, headers=headers, json=json_body, params=params)
        except (httpx.TimeoutException, httpx.ConnectError) as exc:
            if attempt < 2:
                logger.warning("[GATEWAY_RETRY] service=%s attempt=%d reason=%s", service, attempt + 1, type(exc).__name__)
                await asyncio.sleep(0.3 * (2**attempt))
                continue
            logger.error("[GATEWAY_UNREACHABLE] service=%s error=%s", service, exc)
            raise GatewayAPIError(service, 503, str(exc)) from exc

        if resp.status_code in (429, 502, 503, 504) and attempt < 2:
            logger.warning("[GATEWAY_RETRY] service=%s status=%d attempt=%d", service, resp.status_code, attempt + 1)
            await asyncio.sleep(0.3 * (2**attempt))
            continue
        if resp.status_code >= 400:
            logger.error("[GATEWAY_HTTP_ERROR] service=%s status=%d method=%s", service, resp.status_code, method)
            raise GatewayAPIError(service, resp.status_code, resp.text[:300])
        return resp.json() if resp.content else {}

    raise GatewayAPIError(service, 503, "Transient retries exhausted.")


class HttpPlatformGateway:
    """HTTP adapter aligned 1-to-1 with origin/main Backend (:4000) & AI services (:8001-:8004)."""

    def __init__(self, settings: Settings) -> None:
        self.s = settings

    async def get_offer_context(self, bearer_token: str | None, offer_id: str) -> dict[str, Any]:
        data = await _http_json(
            "GET",
            f"{self.s.backend_base_url.rstrip('/')}/api/offers/{offer_id}",
            service="backend",
            bearer_token=bearer_token,
        )
        offer = data.get("data", data)
        profile = offer.get("profile") or {}
        profile_skills = [
            str(s.get("name")) for s in (profile.get("skills") or []) if s.get("name")
        ]
        request_id = offer.get("requestId")
        criteria: list[dict[str, Any]] = []
        if request_id:
            grid_res = await self.get_evaluation_grid(bearer_token, str(request_id))
            grid = grid_res.get("grid")
            if isinstance(grid, dict):
                criteria = list(grid.get("criteria") or [])

        req_skills = [str(c.get("name")) for c in criteria if c.get("name")] or profile_skills
        crit_ids = [str(c.get("id")) for c in criteria if c.get("id")]
        return {
            "offer_id": offer_id,
            "request_id": request_id,
            "title": offer.get("title", offer_id),
            "required_skills": req_skills,
            "criterion_ids": crit_ids,
            "criteria": criteria,
            "grid_ready": bool(crit_ids),
        }

    async def get_evaluation_grid(self, bearer_token: str | None, request_id: str) -> dict[str, Any]:
        data = await _http_json(
            "GET",
            f"{self.s.backend_base_url.rstrip('/')}/api/requests/{request_id}/grid",
            service="backend",
            bearer_token=bearer_token,
        )
        return dict(data.get("data", data))

    async def list_shortlisted_candidates(
        self, bearer_token: str | None, offer_id: str
    ) -> list[dict[str, Any]]:
        data = await _http_json(
            "GET",
            f"{self.s.backend_base_url.rstrip('/')}/api/offers/{offer_id}/applications",
            service="backend",
            bearer_token=bearer_token,
            params={"status": "PRESELECTED", "limit": 100},
        )
        rows = data.get("data", data if isinstance(data, list) else [])
        out: list[dict[str, Any]] = []
        for row in rows:
            cand = row.get("candidate") or {}
            name = (
                f"{cand.get('firstName', '')} {cand.get('lastName', '')}".strip()
                or str(row.get("id"))
            )
            out.append(
                {
                    "application_id": str(row.get("id")),
                    "candidate_name": name,
                    "status": row.get("status", "PRESELECTED"),
                    "suggestions": row.get("suggestions", []),
                }
            )
        return out

    async def inspect_candidate_rag_evidence(
        self,
        bearer_token: str | None,
        *,
        offer_id: str,
        application_id: str,
        skills: list[str],
    ) -> dict[str, Any]:
        query = (
            f"Evaluate candidate skills ({', '.join(skills)}) separating applied work/project "
            "experience from workshops, courses, or missing gaps."
        )
        data = await _http_json(
            "POST",
            f"{self.s.agentic_rag_url.rstrip('/')}/rag/query",
            service="agentic_rag",
            bearer_token=bearer_token,
            json_body={
                "query": query,
                "job_posting_id": offer_id,
                "application_id": application_id,
                "top_k": 6,
            },
            timeout=30.0,
        )
        match_tier = str(data.get("match_tier") or "")
        reasoning = str(data.get("reasoning") or "").strip()
        answer = str(data.get("answer") or "").strip()
        citations = list(data.get("citations") or [])
        focus_gaps: list[str] = []
        if match_tier in {"training_only", "adjacent_or_partial", "insufficient_evidence"}:
            detail = reasoning or answer[:220]
            focus_gaps.append(f"[{match_tier}] {detail}".strip())
        elif any(c.get("section_type") in {"certification_or_course", "skills_list"} for c in citations):
            focus_gaps.append("Verify practical depth of skills evidenced outside work/project sections.")
        return {
            "application_id": application_id,
            "match_tier": match_tier,
            "skills_to_assess": list(skills),
            "focus_gaps": focus_gaps,
            "answer": answer,
            "citations": citations,
        }

    async def list_evaluators(
        self, bearer_token: str | None, skill: str | None = None
    ) -> list[dict[str, Any]]:
        params = {"skill": skill} if skill else None
        data = await _http_json(
            "GET",
            f"{self.s.backend_base_url.rstrip('/')}/api/evaluators",
            service="backend",
            bearer_token=bearer_token,
            params=params,
        )
        rows = data.get("data", data if isinstance(data, list) else [])
        normalized: list[dict[str, Any]] = []
        for ev in rows:
            full_name = (
                ev.get("name")
                or f"{ev.get('firstName', '')} {ev.get('lastName', '')}".strip()
                or str(ev.get("id"))
            )
            normalized.append({**ev, "name": full_name})
        return normalized

    async def get_common_slots(
        self,
        bearer_token: str | None,
        *,
        evaluator_ids: list[str],
        application_id: str | None,
        duration_minutes: int,
        preferred_date: str | None = None,
    ) -> list[dict[str, Any]]:
        params: dict[str, Any] = {
            "evaluatorIds": ",".join(evaluator_ids),
            "durationMinutes": duration_minutes,
            "limit": 30,
        }
        if application_id:
            params["applicationId"] = application_id
        if preferred_date:
            params["from"] = preferred_date if "T" in preferred_date else f"{preferred_date}T00:00:00Z"
        data = await _http_json(
            "GET",
            f"{self.s.backend_base_url.rstrip('/')}/api/evaluators/slots",
            service="backend",
            bearer_token=bearer_token,
            params=params,
        )
        return list(data.get("data", data if isinstance(data, list) else []))

    async def book_interview(self, bearer_token: str | None, payload: dict[str, Any]) -> dict[str, Any]:
        data = await _http_json(
            "POST",
            f"{self.s.backend_base_url.rstrip('/')}/api/interviews",
            service="backend",
            bearer_token=bearer_token,
            json_body=payload,
        )
        return data.get("data", data)

    async def run_rag_filter(self, bearer_token: str | None, payload: dict[str, Any]) -> dict[str, Any]:
        return await _http_json(
            "POST",
            f"{self.s.agentic_rag_url.rstrip('/')}/rag/filter",
            service="agentic_rag",
            bearer_token=bearer_token,
            json_body=payload,
            timeout=45.0,
        )

    async def run_calm_mediator(self, bearer_token: str | None, payload: dict[str, Any]) -> dict[str, Any]:
        application_id = str(payload.get("application_id", ""))
        pvs = list(payload.get("pvs") or [])
        if len(pvs) < 2 and application_id:
            pvs = await self._build_pvs_from_backend(bearer_token, application_id)
        if len(pvs) < 2:
            return {
                "application_id": application_id,
                "status": "INSUFFICIENT_PVS",
                "reason": "Calm Mediator requires at least 2 submitted evaluation PVs in Backend before mediating.",
            }
        return await _http_json(
            "POST",
            f"{self.s.calm_mediator_url.rstrip('/')}/mediator/analyze",
            service="calm_mediator",
            bearer_token=bearer_token,
            json_body={"application_id": application_id, "pvs": pvs},
            timeout=30.0,
        )

    async def _build_pvs_from_backend(self, bearer_token: str | None, application_id: str) -> list[dict[str, Any]]:
        """Translate Backend interview evaluations into Calm Mediator's 3-block EvaluationPV format."""
        res = await _http_json(
            "GET",
            f"{self.s.backend_base_url.rstrip('/')}/api/interviews",
            service="backend",
            bearer_token=bearer_token,
            params={"applicationId": application_id, "limit": 20},
        )
        interviews = list(res.get("data", res if isinstance(res, list) else []))
        pvs: list[dict[str, Any]] = []
        type_map = {"HR": "hr", "TECHNICAL": "technical", "MANAGER": "manager", "TEST": "role_play"}
        for iv in interviews:
            iv_type = type_map.get(str(iv.get("type", "TECHNICAL")), "technical")
            for assign in iv.get("assignments") or []:
                ev_data = assign.get("evaluation") or {}
                scores = ev_data.get("scores") or []
                if not ev_data.get("submittedAt") or not scores:
                    continue
                criteria_by_id = {str(c.get("id")): c for c in (assign.get("criteria") or []) if c.get("id")}
                kpi_rows = []
                numeric_vals: list[int] = []
                for sc in scores:
                    cid = str(sc.get("criterionId", ""))
                    crit = criteria_by_id.get(cid, {})
                    raw_val = int(sc.get("value", 3))
                    clamped = max(1, min(4, raw_val if raw_val <= 4 else 4))
                    numeric_vals.append(clamped)
                    level = str(crit.get("level", "ESSENTIAL")).upper()
                    kpi_rows.append(
                        {
                            "criterion_id": cid or "general",
                            "label": str(crit.get("name") or cid or "Criterion"),
                            "requirement_type": "trainable" if level == "TRAINABLE" else "essential",
                            "scope_status": "assigned",
                            "score": clamped,
                            "scoring_lens": "balanced",
                            "evidence_note": str(sc.get("comment") or "Evaluation score recorded."),
                        }
                    )
                avg_score = sum(numeric_vals) / len(numeric_vals)
                verdict = "advance" if avg_score >= 3.0 else ("hold" if avg_score >= 2.0 else "do_not_advance")
                raw_comment = str(ev_data.get("comment") or "").strip()
                safe_comment = raw_comment if len(raw_comment) >= 3 else "Evaluated against grid criteria."
                pvs.append(
                    {
                        "metadata": {
                            "pv_id": f"pv-{iv.get('id', '')}-{assign.get('evaluatorId', '')}",
                            "application_id": application_id,
                            "jd_version_id": str((iv.get("round") or {}).get("id") or "jd-v1"),
                            "rubric_id": str((iv.get("round") or {}).get("id") or "rubric-v1"),
                            "interview_type": iv_type,
                            "evaluator_id": str(assign.get("evaluatorId", "unknown")),
                            "evaluator_role": "manager" if iv_type == "manager" else "operational_assessor",
                            "submitted_at": str(ev_data.get("submittedAt")),
                        },
                        "kpi_rows": kpi_rows,
                        "overall": {
                            "overall_verdict": verdict,
                            "key_strength": safe_comment[:200],
                            "key_risk_or_gap": safe_comment[:200],
                        },
                    }
                )
        return pvs

    async def get_manager_requirements(self, bearer_token: str | None, request_id: str) -> dict[str, Any]:
        return await _http_json(
            "GET",
            f"{self.s.manager_chatbot_url.rstrip('/')}/api/recruitment-requests/{request_id}",
            service="manager_chatbot",
            bearer_token=bearer_token,
        )


class InMemoryPlatformGateway:
    """Realistic Backend + multi-agent fixture matching origin/main schemas."""

    def __init__(self) -> None:
        base_day = (datetime.now(timezone.utc) + timedelta(days=2)).replace(
            hour=9, minute=0, second=0, microsecond=0
        )
        self.offers: dict[str, dict[str, Any]] = {
            "offer-da-1": {
                "offer_id": "offer-da-1",
                "request_id": "req-da-1",
                "title": "Data Analyst BI",
                "required_skills": ["Python", "SQL", "Power BI"],
                "criterion_ids": ["crit-python", "crit-sql", "crit-powerbi"],
                "criteria": [
                    {"id": "crit-python", "name": "Python", "level": "ESSENTIAL", "weight": 5},
                    {"id": "crit-sql", "name": "SQL", "level": "ESSENTIAL", "weight": 5},
                    {"id": "crit-powerbi", "name": "Power BI", "level": "TRAINABLE", "weight": 2},
                ],
                "grid_ready": True,
            }
        }
        self.candidates: dict[str, list[dict[str, Any]]] = {
            "offer-da-1": [
                {
                    "application_id": "app-amira",
                    "candidate_name": "Amira Benali",
                    "status": "PRESELECTED",
                    "skills_to_assess": ["Python", "SQL", "Power BI"],
                    "focus_gaps": ["Verify Power BI DAX optimization in production"],
                    "rag_summary": "Applied Python ETL + PostgreSQL; Power BI workshop + partial dashboard",
                },
                {
                    "application_id": "app-karim",
                    "candidate_name": "Karim Haddad",
                    "status": "PRESELECTED",
                    "skills_to_assess": ["Python", "SQL", "Power BI"],
                    "focus_gaps": ["Power BI listed only in skills list — probe applied BI delivery"],
                    "rag_summary": "Strong Python scikit-learn & Snowflake SQL; no production Power BI quote",
                },
            ]
        }
        # First-ranked evaluator ev-mehdi is UNAVAILABLE (0 slots) -> triggers adaptive alternative lookup!
        self.evaluators: list[dict[str, Any]] = [
            {
                "id": "ev-mehdi",
                "firstName": "Mehdi",
                "lastName": "Kaci",
                "name": "Mehdi Kaci",
                "department": "Data",
                "skills": ["Python", "SQL", "Power BI", "Machine Learning"],
            },
            {
                "id": "ev-nadia",
                "firstName": "Nadia",
                "lastName": "Mansouri",
                "name": "Nadia Mansouri",
                "department": "Data & BI",
                "skills": ["Python", "SQL", "Power BI"],
            },
            {
                "id": "ev-samir",
                "firstName": "Samir",
                "lastName": "Toumi",
                "name": "Samir Toumi",
                "department": "Engineering",
                "skills": ["Python", "SQL"],
            },
        ]
        self.slots_by_evaluator: dict[str, list[dict[str, Any]]] = {
            "ev-mehdi": [],
            "ev-nadia": [
                {
                    "startsAt": base_day.isoformat(),
                    "endsAt": (base_day + timedelta(hours=1)).isoformat(),
                },
                {
                    "startsAt": (base_day + timedelta(hours=2)).isoformat(),
                    "endsAt": (base_day + timedelta(hours=3)).isoformat(),
                },
            ],
            "ev-samir": [
                {
                    "startsAt": (base_day + timedelta(hours=4)).isoformat(),
                    "endsAt": (base_day + timedelta(hours=5)).isoformat(),
                },
            ],
        }
        self.booked_records: list[dict[str, Any]] = []
        self.mediator_calls: list[dict[str, Any]] = []
        self.rag_filter_calls: list[dict[str, Any]] = []

    async def get_offer_context(self, bearer_token: str | None, offer_id: str) -> dict[str, Any]:
        del bearer_token
        return dict(
            self.offers.get(
                offer_id,
                {
                    "offer_id": offer_id,
                    "request_id": f"req-{offer_id}",
                    "title": f"Offer {offer_id}",
                    "required_skills": ["Python", "SQL"],
                    "criterion_ids": ["crit-1"],
                    "criteria": [{"id": "crit-1", "name": "Python", "level": "ESSENTIAL", "weight": 5}],
                    "grid_ready": True,
                },
            )
        )

    async def get_evaluation_grid(self, bearer_token: str | None, request_id: str) -> dict[str, Any]:
        del bearer_token
        for o in self.offers.values():
            if o.get("request_id") == request_id:
                return {"grid": {"id": f"grid-{request_id}", "criteria": o.get("criteria", [])}, "proposedCriteria": []}
        return {"grid": None, "proposedCriteria": []}

    async def list_shortlisted_candidates(
        self, bearer_token: str | None, offer_id: str
    ) -> list[dict[str, Any]]:
        del bearer_token
        return [dict(c) for c in self.candidates.get(offer_id, [])]

    async def inspect_candidate_rag_evidence(
        self,
        bearer_token: str | None,
        *,
        offer_id: str,
        application_id: str,
        skills: list[str],
    ) -> dict[str, Any]:
        del bearer_token
        for c in self.candidates.get(offer_id, []):
            if c["application_id"] == application_id:
                return {
                    "application_id": application_id,
                    "candidate_name": c["candidate_name"],
                    "skills_to_assess": list(c.get("skills_to_assess") or skills),
                    "focus_gaps": list(c.get("focus_gaps") or []),
                    "answer": c.get("rag_summary", ""),
                }
        return {
            "application_id": application_id,
            "skills_to_assess": skills,
            "focus_gaps": [],
            "answer": "No detailed CV gaps recorded.",
        }

    async def list_evaluators(
        self, bearer_token: str | None, skill: str | None = None
    ) -> list[dict[str, Any]]:
        del bearer_token
        if not skill:
            return [dict(e) for e in self.evaluators]
        s_low = skill.lower()
        return [dict(e) for e in self.evaluators if any(s_low in sk.lower() for sk in e.get("skills", []))]

    async def get_common_slots(
        self,
        bearer_token: str | None,
        *,
        evaluator_ids: list[str],
        application_id: str | None,
        duration_minutes: int,
        preferred_date: str | None = None,
    ) -> list[dict[str, Any]]:
        del bearer_token, application_id, duration_minutes, preferred_date
        if not evaluator_ids:
            return []
        return [dict(s) for s in self.slots_by_evaluator.get(evaluator_ids[0], [])]

    async def book_interview(self, bearer_token: str | None, payload: dict[str, Any]) -> dict[str, Any]:
        del bearer_token
        rec = {
            "id": f"int-{uuid.uuid4().hex[:8]}",
            "status": "PROPOSED",
            **payload,
        }
        self.booked_records.append(rec)
        return rec

    async def run_rag_filter(self, bearer_token: str | None, payload: dict[str, Any]) -> dict[str, Any]:
        del bearer_token
        self.rag_filter_calls.append(payload)
        return {"offer_id": payload.get("offer_id"), "status": "ok", "kept": 2}

    async def run_calm_mediator(self, bearer_token: str | None, payload: dict[str, Any]) -> dict[str, Any]:
        del bearer_token
        self.mediator_calls.append(payload)
        return {
            "application_id": payload.get("application_id"),
            "status": "NEEDS_CLARIFICATION",
            "open_question": "Clarify SQL vs soft skills weighting before Stage 9 sign-off.",
        }

    async def get_manager_requirements(self, bearer_token: str | None, request_id: str) -> dict[str, Any]:
        del bearer_token
        return {"request_id": request_id, "role_title": "Data Analyst BI", "must_have": ["Python", "SQL"]}
