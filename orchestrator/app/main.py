from __future__ import annotations

from contextlib import asynccontextmanager
import logging

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.auth import get_caller_scope
from app.clients import GatewayAPIError, HttpPlatformGateway, PlatformGatewayProtocol
from app.config import get_settings
from app.engine import OrchestratorService
from app.schemas import (
    ApproveOrchestrationRequest,
    CallerScope,
    OrchestrateRequest,
    OrchestratorResponse,
)
from app.store import InMemoryOrchestratorStore, OrchestratorStoreProtocol, PostgresOrchestratorStore


def create_app(
    store: OrchestratorStoreProtocol | None = None,
    gateway: PlatformGatewayProtocol | None = None,
    service: OrchestratorService | None = None,
) -> FastAPI:
    settings = get_settings()
    if not logging.getLogger().handlers:
        logging.basicConfig(
            level=logging.INFO,
            format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
        )

    @asynccontextmanager
    async def lifespan(app_instance: FastAPI):
        active_store = store
        if active_store is None:
            active_store = (
                PostgresOrchestratorStore(settings.database_url)
                if settings.database_url
                else InMemoryOrchestratorStore()
            )
        await active_store.setup()
        active_gw = gateway or HttpPlatformGateway(settings)
        active_svc = service or OrchestratorService(
            store=active_store, gateway=active_gw, settings=settings
        )
        app_instance.state.store = active_store
        app_instance.state.gateway = active_gw
        app_instance.state.service = active_svc
        try:
            yield
        finally:
            await active_store.close()

    app_instance = FastAPI(
        title="DOXA Multi-Agent Orchestrator Service",
        version="0.1.0",
        description="Session-3 adaptive orchestrator routing across Backend, RAG, Chatbot, Scheduler & Mediator.",
        lifespan=lifespan,
    )

    origins = [o.strip() for o in settings.cors_allowed_origins.split(",") if o.strip()]
    app_instance.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    def _get_service() -> OrchestratorService:
        return app_instance.state.service

    @app_instance.get("/health")
    async def health() -> dict[str, object]:
        return {
            "status": "ok",
            "service": "orchestrator",
            "port": settings.port,
        }

    @app_instance.post("/orchestrator/run", response_model=OrchestratorResponse)
    async def run_orchestration(
        req: OrchestrateRequest,
        caller: CallerScope = Depends(get_caller_scope),
        svc: OrchestratorService = Depends(_get_service),
    ) -> OrchestratorResponse:
        try:
            return await svc.run(req, caller)
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except GatewayAPIError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app_instance.post("/orchestrator/{thread_id}/approve", response_model=OrchestratorResponse)
    async def approve_orchestration(
        thread_id: str,
        req: ApproveOrchestrationRequest,
        caller: CallerScope = Depends(get_caller_scope),
        svc: OrchestratorService = Depends(_get_service),
    ) -> OrchestratorResponse:
        try:
            return await svc.approve(thread_id, req, caller)
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except GatewayAPIError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app_instance.get("/orchestrator/{thread_id}", response_model=OrchestratorResponse)
    async def get_orchestration(
        thread_id: str,
        caller: CallerScope = Depends(get_caller_scope),
        svc: OrchestratorService = Depends(_get_service),
    ) -> OrchestratorResponse:
        if caller.role not in {"internal_evaluator", "internal_recruiter", "hr_director", "manager"}:
            raise HTTPException(status_code=403, detail=f"Role '{caller.role}' cannot inspect orchestration threads.")
        res = await svc.get_session(thread_id)
        if res is None:
            raise HTTPException(status_code=404, detail=f"Unknown thread_id: {thread_id}")
        if (
            caller.allowed_job_posting_ids is not None
            and res.offer_id
            and res.offer_id not in caller.allowed_job_posting_ids
        ):
            raise HTTPException(status_code=403, detail=f"Access denied to offer '{res.offer_id}'.")
        return res

    return app_instance


app = create_app()
