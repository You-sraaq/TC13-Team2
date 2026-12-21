"""FastAPI router and standalone app for the DOXA Manager Requirements Chatbot."""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Any

from fastapi import APIRouter, Depends, FastAPI, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from .agent.handoff import to_rag_jd_payload
from .agent.providers import create_provider
from .auth import make_auth_dependency
from .config.env import AppEnv, load_env
from .database.factory import open_repositories
from .service import AgentDomainError, AuthUser, ManagerRequirementsService


class CreateSessionBody(BaseModel):
    initial_message: str | None = Field(default=None, alias="initialMessage")
    department: str | None = None

    model_config = {"populate_by_name": True}


class SendMessageBody(BaseModel):
    message: str = Field(min_length=1)


class ModifyDraftBody(BaseModel):
    updates: dict[str, Any]
    summary: str | None = None


class ConfirmSheetBody(BaseModel):
    confirmed: bool
    comment: str | None = None


def create_manager_router(
    *,
    service: ManagerRequirementsService,
    env: AppEnv,
) -> APIRouter:
    """Build an APIRouter that can run standalone or be mounted into agentic/app/main.py later."""
    router = APIRouter(prefix="/api/recruitment-requests", tags=["manager-requirements"])
    get_user = make_auth_dependency(env)

    @router.post("/sessions", status_code=status.HTTP_201_CREATED)
    async def create_session(
        body: CreateSessionBody,
        user: AuthUser = Depends(get_user),
    ) -> dict[str, Any]:
        out = await service.create_session(
            owner_id=user.id,
            owner_role=user.role,
            department=body.department or user.department,
            initial_message=body.initial_message,
        )
        return {
            "request": out.request.to_api_dict(),
            "reply": out.reply,
            "validation": out.validation.model_dump(by_alias=True),
            "usage": out.usage.model_dump(),
        }

    @router.post("/sessions/{request_id}/messages")
    async def send_message(
        request_id: str,
        body: SendMessageBody,
        user: AuthUser = Depends(get_user),
    ) -> dict[str, Any]:
        out = await service.send_message(
            request_id=request_id,
            actor_id=user.id,
            message=body.message,
        )
        return {
            "request": out.request.to_api_dict(),
            "reply": out.reply,
            "validation": out.validation.model_dump(by_alias=True),
            "usedFallbackQuestion": out.used_fallback_question,
            "usage": out.usage.model_dump(),
        }

    @router.get("/sessions/{request_id}/messages")
    def list_messages(
        request_id: str,
        user: AuthUser = Depends(get_user),
    ) -> dict[str, Any]:
        msgs = service.get_messages(request_id, user=user)
        return {
            "messages": [
                {
                    "id": m.id,
                    "role": m.role,
                    "content": m.content,
                    "step": m.step,
                    "metadata": m.metadata,
                    "createdAt": m.created_at,
                }
                for m in msgs
            ]
        }

    @router.get("/ready-for-drh")
    def list_ready_for_drh(
        limit: int = Query(default=50, ge=1, le=200),
        offset: int = Query(default=0, ge=0),
        user: AuthUser = Depends(get_user),
    ) -> dict[str, Any]:
        sheets, total = service.list_ready_for_drh(limit=limit, offset=offset, user=user)
        return {
            "items": [s.model_dump(by_alias=True, mode="json") for s in sheets],
            "total": total,
            "limit": limit,
            "offset": offset,
        }

    @router.get("/{request_id}")
    def get_request(
        request_id: str,
        user: AuthUser = Depends(get_user),
    ) -> dict[str, Any]:
        record = service.get_request(request_id, user=user)
        if record is None:
            raise AgentDomainError("NOT_FOUND", 404, "Recruitment request not found.")
        versions = service.get_versions(request_id)
        return {
            "request": record.to_api_dict(),
            "versions": [
                {
                    "version": v.version,
                    "eventType": v.event_type,
                    "changedBy": v.changed_by,
                    "changeSummary": v.change_summary,
                    "createdAt": v.created_at,
                }
                for v in versions
            ],
        }

    @router.patch("/{request_id}")
    async def modify_before_confirm(
        request_id: str,
        body: ModifyDraftBody,
        user: AuthUser = Depends(get_user),
    ) -> dict[str, Any]:
        out = await service.modify_before_confirm(
            request_id=request_id,
            actor_id=user.id,
            updates=body.updates,
            summary=body.summary,
        )
        return {
            "request": out.request.to_api_dict(),
            "reply": out.reply,
            "validation": out.validation.model_dump(by_alias=True),
        }

    @router.post("/{request_id}/confirm")
    async def confirm_sheet(
        request_id: str,
        body: ConfirmSheetBody,
        user: AuthUser = Depends(get_user),
    ) -> dict[str, Any]:
        if not body.confirmed:
            raise AgentDomainError("VALIDATION_ERROR", 400, "confirmed must be true.")
        updated, sheet = await service.confirm_sheet(
            request_id=request_id,
            actor_id=user.id,
            comment=body.comment,
        )
        return {
            "request": updated.to_api_dict(),
            "finalSheet": sheet.model_dump(by_alias=True, mode="json"),
        }

    @router.get("/{request_id}/rag-handoff")
    def get_rag_handoff(
        request_id: str,
        job_posting_id: str | None = Query(default=None),
        user: AuthUser = Depends(get_user),
    ) -> dict[str, Any]:
        record = service.get_request(request_id, user=user)
        if record is None:
            raise AgentDomainError("NOT_FOUND", 404, "Recruitment request not found.")
        if record.final_sheet is None or record.status != "ready_for_drh":
            raise AgentDomainError(
                "CONFLICT",
                409,
                "RAG handoff payload is only available once status is ready_for_drh.",
            )
        return to_rag_jd_payload(record.final_sheet, job_posting_id=job_posting_id)

    return router


def create_app(
    *,
    env: AppEnv | None = None,
    service: ManagerRequirementsService | None = None,
) -> FastAPI:
    cfg = env or load_env()
    state_box: dict[str, Any] = {"conn": None, "db_backend": "custom"}

    if service is None:
        conn, req_repo, msg_repo, backend = open_repositories(cfg)
        state_box["conn"] = conn
        state_box["db_backend"] = backend
        provider = create_provider(cfg)
        svc = ManagerRequirementsService(
            provider=provider,
            requests=req_repo,
            messages=msg_repo,
            max_turns_per_request=cfg.max_turns_per_request,
            max_tokens_per_request=cfg.max_tokens_per_request,
            checkpointer=getattr(conn, "checkpointer", None),
        )
    else:
        svc = service

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        try:
            yield
        finally:
            if state_box["conn"] is not None:
                state_box["conn"].close()

    app = FastAPI(title="DOXA Manager Requirements Chatbot", version="0.2.0", lifespan=lifespan)

    if cfg.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=list(cfg.cors_origins),
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    @app.exception_handler(AgentDomainError)
    async def handle_domain_error(_request, exc: AgentDomainError):
        return JSONResponse(
            status_code=exc.status_code,
            content={"code": exc.code, "message": str(exc)},
        )

    @app.get("/health")
    def health() -> dict[str, str]:
        return {
            "status": "ok",
            "provider": svc.provider_name,
            "authMode": cfg.auth_mode,
            "database": state_box["db_backend"],
        }

    app.include_router(create_manager_router(service=svc, env=cfg))
    return app


def get_default_app() -> FastAPI:
    return create_app()
