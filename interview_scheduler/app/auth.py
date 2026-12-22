from __future__ import annotations

from fastapi import Depends, Header, HTTPException
import httpx

from app.config import Settings, get_settings
from app.schemas import CallerScope, UserRole


_PRISMA_TO_USER_ROLE: dict[str, UserRole] = {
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
    x_mock_user_id: str | None = Header(default=None),
    x_mock_role: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
) -> CallerScope:
    """Resolve authenticated CallerScope via Backend /api/auth/me (fail-closed unless ALLOW_MOCK_SCOPE=true)."""
    if authorization and authorization.lower().startswith("bearer "):
        url = f"{settings.backend_base_url.rstrip('/')}/api/auth/me"
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(url, headers={"Authorization": authorization})
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=401,
                detail=f"Authentication service unavailable: {exc}",
            ) from exc

        if resp.status_code != 200:
            raise HTTPException(status_code=401, detail="Invalid or expired bearer token.")

        payload = resp.json()
        user_data = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(user_data, dict):
            raise HTTPException(status_code=401, detail="Malformed auth response.")

        user_id = str(user_data.get("id") or "")
        raw_role = str(user_data.get("role") or "")
        mapped_role = _PRISMA_TO_USER_ROLE.get(raw_role)
        if not user_id or mapped_role is None:
            raise HTTPException(status_code=403, detail=f"Unsupported user role: {raw_role}")
        return CallerScope(user_id=user_id, role=mapped_role, bearer_token=authorization)

    if settings.allow_mock_scope:
        raw_mock_role = x_mock_role or "internal_evaluator"
        mapped_mock_role = _PRISMA_TO_USER_ROLE.get(raw_mock_role)
        if mapped_mock_role is None:
            raise HTTPException(
                status_code=400, detail=f"Invalid mock role: {raw_mock_role}"
            )
        return CallerScope(
            user_id=x_mock_user_id or "mock-user",
            role=mapped_mock_role,
            bearer_token=None,
        )

    raise HTTPException(
        status_code=401,
        detail="Missing Bearer token (ALLOW_MOCK_SCOPE=false).",
    )
