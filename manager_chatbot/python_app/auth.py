"""Aligned authentication supporting Backend JWT /me/scope (like agentic/app/auth.py), api_key, and dev headers."""

from __future__ import annotations

import secrets
from collections.abc import Awaitable, Callable

import httpx
from fastapi import Header, HTTPException, status

from .config.env import AppEnv, load_env
from .service import AuthUser, normalize_role


_ALLOWED_ROLES = {"manager", "drh", "hr_director", "admin"}


async def resolve_auth_user(
    *,
    env: AppEnv,
    authorization: str | None = None,
    x_user_id: str | None = None,
    x_user_role: str | None = None,
    x_dev_user_id: str | None = None,
    x_dev_role: str | None = None,
    x_department: str | None = None,
) -> AuthUser:
    """Resolve AuthUser from Backend /me/scope JWT, api_key, or dev headers."""
    if env.auth_mode == "api_key":
        token = ""
        if authorization and authorization.lower().startswith("bearer "):
            token = authorization[7:].strip()
        if not token or not secrets.compare_digest(token, env.api_auth_token):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "UNAUTHORIZED", "message": "Invalid or missing Bearer token."},
            )
    elif authorization and authorization.lower().startswith("bearer "):
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(
                    f"{env.backend_base_url.rstrip('/')}/me/scope",
                    headers={"Authorization": authorization},
                )
            if resp.status_code == 200:
                data = resp.json()
                raw_role = str(data.get("role", "")).strip()
                user_id = str(data.get("user_id", "")).strip()
                if user_id and raw_role in _ALLOWED_ROLES:
                    return AuthUser(
                        id=user_id,
                        role=normalize_role(raw_role),  # type: ignore[arg-type]
                        department=data.get("department"),
                    )
            if not env.allow_mock_scope:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail={"code": "UNAUTHORIZED", "message": "Invalid or expired token."},
                )
        except httpx.HTTPError as exc:
            if not env.allow_mock_scope:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail={"code": "SCOPE_UNAVAILABLE", "message": f"Backend scope service unreachable: {exc}"},
                ) from exc

    if env.auth_mode == "dev" and not env.allow_mock_scope:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHORIZED", "message": "Authorization header required."},
        )

    user_id = (x_dev_user_id or x_user_id or "").strip()
    raw_role = (x_dev_role or x_user_role or "").strip()
    if not user_id or not raw_role:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHORIZED", "message": "Missing user id or role header."},
        )
    if raw_role not in _ALLOWED_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN", "message": f"Unsupported role: {raw_role}"},
        )
    return AuthUser(
        id=user_id,
        role=normalize_role(raw_role),  # type: ignore[arg-type]
        department=x_department.strip() if x_department else None,
    )


def make_auth_dependency(env: AppEnv | None = None) -> Callable[..., Awaitable[AuthUser]]:
    cfg = env or load_env()

    async def _dependency(
        authorization: str | None = Header(default=None),
        x_user_id: str | None = Header(default=None),
        x_user_role: str | None = Header(default=None),
        x_dev_user_id: str | None = Header(default=None),
        x_dev_role: str | None = Header(default=None),
        x_department: str | None = Header(default=None),
    ) -> AuthUser:
        return await resolve_auth_user(
            env=cfg,
            authorization=authorization,
            x_user_id=x_user_id,
            x_user_role=x_user_role,
            x_dev_user_id=x_dev_user_id,
            x_dev_role=x_dev_role,
            x_department=x_department,
        )

    return _dependency
