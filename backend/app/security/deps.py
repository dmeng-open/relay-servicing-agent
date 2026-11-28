from typing import Annotated

from fastapi import Depends, Request

from app.api.errors import forbidden, unauthenticated
from app.config import get_settings
from app.security.tokens import API_AUDIENCE, DELEGATED_AUDIENCE, Principal, TokenError, verify


def _bearer(request: Request) -> str:
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise unauthenticated()
    return token


def _verify_any(token: str, audiences: tuple[str, ...]) -> Principal:
    settings = get_settings()
    for audience in audiences:
        try:
            return verify(settings, token, audience)
        except TokenError:
            continue
    raise unauthenticated("Invalid or expired token")


def api_principal(request: Request) -> Principal:
    return _verify_any(_bearer(request), (API_AUDIENCE,))


def any_principal(request: Request) -> Principal:
    """Customer, operator or delegated token. Use only on read routes that also check ownership."""
    return _verify_any(_bearer(request), (API_AUDIENCE, DELEGATED_AUDIENCE))


def delegated_principal(request: Request) -> Principal:
    principal = _verify_any(_bearer(request), (DELEGATED_AUDIENCE,))
    if principal.role != "delegate":
        raise forbidden()
    return principal


def customer_principal(principal: Annotated[Principal, Depends(api_principal)]) -> Principal:
    if principal.role != "customer":
        raise forbidden("Customer access required")
    return principal


def operator_principal(principal: Annotated[Principal, Depends(api_principal)]) -> Principal:
    if principal.role != "operator" or not principal.can("operate"):
        raise forbidden("Operator access required")
    return principal


ApiPrincipal = Annotated[Principal, Depends(api_principal)]
AnyPrincipal = Annotated[Principal, Depends(any_principal)]
CustomerPrincipal = Annotated[Principal, Depends(customer_principal)]
OperatorPrincipal = Annotated[Principal, Depends(operator_principal)]
DelegatedPrincipal = Annotated[Principal, Depends(delegated_principal)]
