from fastapi import APIRouter
from sqlalchemy import select, text

from app.api.errors import AppError, not_found
from app.api.schemas import DemoLoginIn, MetaOut, PrincipalOut, ScenarioOut, SessionOut
from app.config import get_settings
from app.db.base import session_scope
from app.db.models import Customer
from app.domain import fixtures
from app.security.tokens import ROLE_SCOPES, Principal, issue

router = APIRouter()


@router.get("/healthz", tags=["ops"])
def healthz() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/readyz", tags=["ops"])
def readyz() -> dict[str, str]:
    try:
        with session_scope() as session:
            version = session.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
    except Exception as exc:
        raise AppError(503, "unavailable", "Database not ready") from exc
    return {"status": "ready", "migration": version}


@router.get("/v1/meta", response_model=MetaOut, tags=["meta"])
def meta() -> MetaOut:
    s = get_settings()
    live = s.model_provider == "openai"
    return MetaOut(
        mode="live" if live else "fixture",
        model=s.model_name if live else "fixture-rules-v1",
        demo_mode=s.demo_mode,
        live_available=s.live_available,
    )


def _require_demo() -> None:
    if not get_settings().demo_mode:
        raise not_found("Route")


@router.get("/v1/demo/scenarios", response_model=list[ScenarioOut], tags=["demo"])
def scenarios() -> list[ScenarioOut]:
    _require_demo()
    return [ScenarioOut(**s.__dict__) for s in fixtures.SCENARIOS]


def principal_out(p: Principal) -> PrincipalOut:
    return PrincipalOut(
        id=p.id, role=p.role, display_name=p.display_name, customer_id=p.customer_id, scope=list(p.scopes)
    )


@router.post("/v1/auth/demo-login", response_model=SessionOut, tags=["auth"])
def demo_login(body: DemoLoginIn) -> SessionOut:
    _require_demo()
    if body.principal_id in fixtures.OPERATORS:
        principal = Principal(
            id=body.principal_id,
            role="operator",
            customer_id=None,
            scopes=ROLE_SCOPES["operator"],
            display_name=fixtures.OPERATORS[body.principal_id],
        )
    else:
        with session_scope() as session:
            customer = session.scalar(select(Customer).where(Customer.id == body.principal_id))
        if customer is None:
            raise not_found("Principal")
        principal = Principal(
            id=customer.id,
            role="customer",
            customer_id=customer.id,
            scopes=ROLE_SCOPES["customer"],
            display_name=customer.display_name,
        )
    token, expires = issue(get_settings(), principal)
    return SessionOut(token=token, expires_at=expires, principal=principal_out(principal))
