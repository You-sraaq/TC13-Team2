from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.auth import get_caller_scope
from app.backend_client import (
    BackendAPIError,
    BackendInterviewClientProtocol,
    HttpBackendInterviewClient,
)
from app.config import get_settings
from app.schemas import (
    CallerScope,
    ChatScheduleRequest,
    ConfirmScheduleRequest,
    ProposeScheduleRequest,
    ScheduleBrief,
)
from app.store import InMemorySchedulerStore, PostgresSchedulerStore, SchedulerStoreProtocol
from app.workflow import InterviewSchedulerService


def create_app(
    store: SchedulerStoreProtocol | None = None,
    backend: BackendInterviewClientProtocol | None = None,
    service: InterviewSchedulerService | None = None,
) -> FastAPI:
    settings = get_settings()

    @asynccontextmanager
    async def lifespan(app_instance: FastAPI):
        active_store = store
        if active_store is None:
            if settings.database_url:
                active_store = PostgresSchedulerStore(settings.database_url)
            else:
                active_store = InMemorySchedulerStore()
        await active_store.setup()
        active_backend = backend or HttpBackendInterviewClient(settings.backend_base_url)
        active_service = service or InterviewSchedulerService(
            store=active_store, backend=active_backend, settings=settings
        )
        app_instance.state.store = active_store
        app_instance.state.backend = active_backend
        app_instance.state.service = active_service
        try:
            yield
        finally:
            await active_store.close()

    app_instance = FastAPI(
        title="DOXA Aligned Interview Scheduler Service",
        version="0.1.0",
        description="Standalone LangGraph interview affectation & 2-chance rescheduling agent backed by Backend APIs.",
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

    def _get_service() -> InterviewSchedulerService:
        return app_instance.state.service

    @app_instance.get("/health")
    async def health() -> dict[str, object]:
        return {
            "status": "ok",
            "service": "interview_scheduler",
            "port": settings.port,
        }

    @app_instance.post("/scheduler/propose", response_model=ScheduleBrief)
    async def propose_schedule(
        req: ProposeScheduleRequest,
        caller: CallerScope = Depends(get_caller_scope),
        svc: InterviewSchedulerService = Depends(_get_service),
    ) -> ScheduleBrief:
        try:
            return await svc.propose(req, caller)
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except BackendAPIError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app_instance.post("/scheduler/chat", response_model=ScheduleBrief)
    async def chat_schedule(
        req: ChatScheduleRequest,
        caller: CallerScope = Depends(get_caller_scope),
        svc: InterviewSchedulerService = Depends(_get_service),
    ) -> ScheduleBrief:
        try:
            return await svc.chat(req, caller)
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except BackendAPIError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app_instance.post("/scheduler/{thread_id}/confirm", response_model=ScheduleBrief)
    async def confirm_schedule(
        thread_id: str,
        req: ConfirmScheduleRequest,
        caller: CallerScope = Depends(get_caller_scope),
        svc: InterviewSchedulerService = Depends(_get_service),
    ) -> ScheduleBrief:
        try:
            return await svc.confirm(thread_id, req, caller)
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except BackendAPIError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app_instance.get("/scheduler/{thread_id}", response_model=ScheduleBrief)
    async def get_schedule_session(
        thread_id: str,
        caller: CallerScope = Depends(get_caller_scope),
        svc: InterviewSchedulerService = Depends(_get_service),
    ) -> ScheduleBrief:
        del caller
        brief = await svc.get_session(thread_id)
        if brief is None:
            raise HTTPException(status_code=404, detail=f"Unknown thread_id: {thread_id}")
        return brief

    return app_instance


app = create_app()
