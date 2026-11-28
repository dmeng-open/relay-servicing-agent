import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal

import jwt

from app.config import Settings

Role = Literal["customer", "operator", "delegate"]
Scope = Literal["read", "approve", "operate"]

API_AUDIENCE = "relay-api"
DELEGATED_AUDIENCE = "relay-delegated"
ISSUER = "relay-demo"

ROLE_SCOPES: dict[Role, tuple[Scope, ...]] = {
    "customer": ("read", "approve"),
    "operator": ("read", "operate"),
    "delegate": ("read",),
}
ROLE_TTL = {"customer": timedelta(minutes=60), "operator": timedelta(minutes=60), "delegate": timedelta(minutes=15)}


@dataclass(frozen=True)
class Principal:
    """The server-derived identity. The model and request bodies never choose it."""

    id: str
    role: Role
    customer_id: str | None
    scopes: tuple[Scope, ...]
    display_name: str

    def can(self, scope: Scope) -> bool:
        return scope in self.scopes


class TokenError(Exception):
    pass


def issue(settings: Settings, principal: Principal, now: datetime | None = None) -> tuple[str, datetime]:
    issued = now or datetime.now(UTC)
    expires = issued + ROLE_TTL[principal.role]
    claims = {
        "sub": principal.id,
        "role": principal.role,
        "cid": principal.customer_id,
        "scope": " ".join(principal.scopes),
        "name": principal.display_name,
        "aud": DELEGATED_AUDIENCE if principal.role == "delegate" else API_AUDIENCE,
        "iss": ISSUER,
        "iat": issued,
        "exp": expires,
        "jti": str(uuid.uuid4()),
    }
    return jwt.encode(claims, settings.auth_secret.get_secret_value(), algorithm="HS256"), expires


def verify(settings: Settings, token: str, audience: str) -> Principal:
    try:
        claims = jwt.decode(
            token,
            settings.auth_secret.get_secret_value(),
            algorithms=["HS256"],
            audience=audience,
            issuer=ISSUER,
            options={"require": ["exp", "iat", "sub", "aud", "iss"]},
        )
    except jwt.PyJWTError as exc:
        raise TokenError(type(exc).__name__) from exc
    role = claims.get("role")
    if role not in ROLE_SCOPES:
        raise TokenError("unknown role")
    granted = set(claims.get("scope", "").split())
    scopes = tuple(s for s in ROLE_SCOPES[role] if s in granted)
    customer_id = claims.get("cid")
    if role in ("customer", "delegate") and not customer_id:
        raise TokenError("customer token without customer")
    return Principal(
        id=claims["sub"],
        role=role,
        customer_id=customer_id,
        scopes=scopes,
        display_name=claims.get("name", claims["sub"]),
    )
