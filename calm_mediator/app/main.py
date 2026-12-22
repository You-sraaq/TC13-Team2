from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.auth import get_caller_scope
from app.config import get_settings
from app.mediator import MediationService
from app.schemas import (
    CallerScope,
    ConflictBrief,
    ConfirmMediationRequest,
    HRResolutionRequest,
    MediateRequest,
)
from app.store import InMemoryMediationStore, MediationStoreProtocol, PostgresMediationStore


def create_app(
    store: MediationStoreProtocol | None = None,
    service: MediationService | None = None,
) -> FastAPI:
    settings = get_settings()

    @asynccontextmanager
    async def lifespan(app_instance: FastAPI):
        active_store = store
        if active_store is None:
            if settings.database_url:
                active_store = PostgresMediationStore(settings.database_url)
            else:
                active_store = InMemoryMediationStore()
        await active_store.setup()
        active_service = service or MediationService(store=active_store)
        app_instance.state.store = active_store
        app_instance.state.service = active_service
        try:
            yield
        finally:
            await active_store.close()

    app_instance = FastAPI(
        title="DOXA Calm Mediator Service",
        version="0.1.0",
        description="Standalone LangGraph PV conflict-resolution service (Stages 8-9).",
        lifespan=lifespan,
    )

    origins = [
        o.strip() for o in settings.cors_allowed_origins.split(",") if o.strip()
    ]
    app_instance.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    def _get_service() -> MediationService:
        return app_instance.state.service

    @app_instance.get("/health")
    async def health() -> dict[str, object]:
        return {
            "status": "ok",
            "service": "calm_mediator",
            "port": settings.port,
        }

    @app_instance.post("/mediator/analyze", response_model=ConflictBrief)
    async def analyze_mediation(
        req: MediateRequest,
        caller: CallerScope = Depends(get_caller_scope),
        svc: MediationService = Depends(_get_service),
    ) -> ConflictBrief:
        del caller  # Authenticated scope verified
        try:
            return await svc.analyze(req)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app_instance.post("/mediator/{thread_id}/confirm", response_model=ConflictBrief)
    async def confirm_mediation(
        thread_id: str,
        req: ConfirmMediationRequest,
        caller: CallerScope = Depends(get_caller_scope),
        svc: MediationService = Depends(_get_service),
    ) -> ConflictBrief:
        try:
            return await svc.confirm(thread_id, req, caller)
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app_instance.post("/mediator/{thread_id}/resolve", response_model=ConflictBrief)
    async def resolve_mediation(
        thread_id: str,
        req: HRResolutionRequest,
        caller: CallerScope = Depends(get_caller_scope),
        svc: MediationService = Depends(_get_service),
    ) -> ConflictBrief:
        try:
            return await svc.resolve_hr(thread_id, req, caller)
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app_instance.get("/mediator/{thread_id}", response_model=ConflictBrief)
    async def get_mediation_brief(
        thread_id: str,
        caller: CallerScope = Depends(get_caller_scope),
        svc: MediationService = Depends(_get_service),
    ) -> ConflictBrief:
        del caller
        brief = await svc.get_brief(thread_id)
        if brief is None:
            raise HTTPException(status_code=404, detail=f"Unknown thread_id: {thread_id}")
        return brief

    return app_instance


app = create_app()
