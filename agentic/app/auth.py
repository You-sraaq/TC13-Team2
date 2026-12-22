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


def _scope_from_backend_payload(payload: dict) -> CallerScope:
    if "data" in payload and isinstance(payload["data"], dict):
        user = payload["data"]
        raw_role = str(user.get("role", "")).strip()
        mapped_role = _BACKEND_ROLE_MAP.get(raw_role)
        user_id = str(user.get("id", "")).strip()
        if not user_id or not mapped_role:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Unsupported Backend role: {raw_role}",
            )
        return CallerScope(user_id=user_id, role=mapped_role)
    return CallerScope.model_validate(payload)


async def get_caller_scope(
    authorization: str | None = Header(default=None),
    x_dev_user_id: str | None = Header(default=None),
    x_dev_role: UserRole | None = Header(default=None),
    x_dev_allowed_applications: str | None = Header(default=None),
) -> CallerScope:
    """Resolve CallerScope from Backend /api/auth/me using forwarded JWT (dev headers only when ALLOW_MOCK_SCOPE=true)."""
    settings = get_settings()

    if authorization:
        base = settings.backend_base_url.rstrip("/")
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(
                    f"{base}/api/auth/me",
                    headers={"Authorization": authorization},
                )
            if resp.status_code == 200:
                return _scope_from_backend_payload(resp.json())
            if not settings.allow_mock_scope:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid or expired token",
                )
        except httpx.HTTPError as exc:
            if not settings.allow_mock_scope:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail=f"Backend auth service unreachable: {exc}",
                ) from exc

    if not settings.allow_mock_scope:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authorization header required",
        )

    allowed_apps = (
        [item.strip() for item in x_dev_allowed_applications.split(",") if item.strip()]
        if x_dev_allowed_applications
        else None
    )
    return CallerScope(
        user_id=x_dev_user_id or "dev-recruiter-1",
        role=x_dev_role or "internal_recruiter",
        allowed_application_ids=allowed_apps,
    )
