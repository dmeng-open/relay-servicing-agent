import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.agent.runner import RunService, reconcile_interrupted
from app.api import routes_delegated, routes_operator, routes_public, routes_runs
from app.api.errors import install_error_handlers
from app.config import get_settings
from app.domain import policy_search


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    reconcile_interrupted()
    policy_search.warm_up()
    app.state.runs = RunService(get_settings())
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Relay API", version="1.0.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["authorization", "content-type", "last-event-id"],
    )

    @app.middleware("http")
    async def request_id(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        request.state.request_id = str(uuid.uuid4())
        response = await call_next(request)
        response.headers["x-request-id"] = request.state.request_id
        return response

    install_error_handlers(app)
    app.include_router(routes_public.router)
    app.include_router(routes_runs.router)
    app.include_router(routes_operator.router)
    app.include_router(routes_delegated.router)
    return app


app = create_app()
