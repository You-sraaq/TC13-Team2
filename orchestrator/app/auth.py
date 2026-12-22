from __future__ import annotations

import httpx
from fastapi import Header, HTTPException, status

from app.config import get_settings
from app.schemas import CallerScope, UserRole


_BACKEND_ROLE_MAP: dict[str, UserRole] = {
    "RECRUITER": "internal_recruiter",
    "EVALUATION_COORDINATOR": "internal_evaluator",
    "EVALUATOR": "operational_assessor",
    "DRH": "hr_director",
    "MANAGER": "manager",
    "internal_recruiter": "internal_recruiter",
    "internal_evaluator": "internal_evaluator",
    "operational_assessor": "operational_assessor",
    "hr_director": "hr_director",
    "manager": "manager",
}


async def get_caller_scope(
    authorization: str | None = Header(default=None),
    x_dev_user_id: str | None = Header(default=None),
    x_dev_role: UserRole | None = Header(default=None),
    x_dev_allowed_applications: str | None = Header(default=None),
) -> CallerScope:
    """Resolve CallerScope from Backend /api/auth/me; dev headers require ALLOW_MOCK_SCOPE=true."""
    settings = get_settings()

    if authorization and authorization.lower().startswith("bearer "):
        base = settings.backend_base_url.rstrip("/")
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                # Prefer Backend /api/me/scope (includes allowed_job_posting_ids & allowed_application_ids)
                scope_resp = await client.get(f"{base}/api/me/scope", headers={"Authorization": authorization})
                if scope_resp.status_code == 200:
                    payload = scope_resp.json()
                    if "role" in payload and "user_id" in payload:
                        return CallerScope(
                            user_id=str(payload["user_id"]),
                            role=payload["role"],
                            bearer_token=authorization,
                            allowed_job_posting_ids=payload.get("allowed_job_posting_ids"),
                            allowed_application_ids=payload.get("allowed_application_ids"),
                        )
                resp = await client.get(f"{base}/api/auth/me", headers={"Authorization": authorization})
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Failed to verify token with Backend auth: {exc}",
            ) from exc

        if resp.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired Backend JWT.",
            )
        payload = resp.json()
        user = payload.get("data", payload)
        raw_role = str(user.get("role", "")).strip()
        mapped = _BACKEND_ROLE_MAP.get(raw_role)
        uid = str(user.get("id", "")).strip()
        if not uid or not mapped:
            raise HTTPException(status_code=403, detail=f"Unsupported Backend role: {raw_role}")
        return CallerScope(user_id=uid, role=mapped, bearer_token=authorization)

    if settings.allow_mock_scope and x_dev_user_id and x_dev_role:
        allowed_apps = (
            [a.strip() for a in x_dev_allowed_applications.split(",") if a.strip()]
            if x_dev_allowed_applications
            else None
        )
        return CallerScope(
            user_id=x_dev_user_id,
            role=x_dev_role,
            allowed_application_ids=allowed_apps,
        )

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication required: provide Bearer JWT (ALLOW_MOCK_SCOPE=false).",
    )
