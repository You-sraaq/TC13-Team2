from __future__ import annotations

import httpx
from fastapi import Header, HTTPException, status

from app.config import get_settings
from app.schemas import CallerScope, UserRole


async def get_caller_scope(
    authorization: str | None = Header(default=None),
    x_dev_user_id: str | None = Header(default=None),
    x_dev_role: UserRole | None = Header(default=None),
    x_dev_allowed_applications: str | None = Header(default=None),
) -> CallerScope:
    """Resolve CallerScope from Backend /me/scope using forwarded JWT (or dev headers when enabled)."""
    settings = get_settings()

    if authorization:
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(
                    f"{settings.backend_base_url.rstrip('/')}/me/scope",
                    headers={"Authorization": authorization},
                )
            if resp.status_code == 200:
                return CallerScope.model_validate(resp.json())
            if not settings.allow_mock_scope:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid or expired token",
                )
        except httpx.HTTPError as exc:
            if not settings.allow_mock_scope:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail=f"Backend scope service unreachable: {exc}",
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
