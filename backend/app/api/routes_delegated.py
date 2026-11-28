"""Delegated personal-agent interface. Plain HTTP with scoped tokens; this is not A2A protocol compliance."""

import uuid

from fastapi import APIRouter, Request

from app.api.routes_runs import owned_conversation, start_run
from app.api.schemas import DelegatedAccepted, DelegatedGrantOut, DelegatedInvestigationIn
from app.config import get_settings
from app.db.base import session_scope
from app.db.models import Conversation
from app.security.deps import CustomerPrincipal, DelegatedPrincipal
from app.security.tokens import DELEGATED_AUDIENCE, ROLE_SCOPES, Principal, issue

router = APIRouter(prefix="/v1/delegated", tags=["delegated"])


@router.post("/grants", response_model=DelegatedGrantOut, status_code=201)
def mint_grant(principal: CustomerPrincipal) -> DelegatedGrantOut:
    delegate = Principal(
        id=f"{principal.id}:delegate",
        role="delegate",
        customer_id=principal.customer_id,
        scopes=ROLE_SCOPES["delegate"],
        display_name=f"Personal agent for {principal.display_name}",
    )
    token, expires = issue(get_settings(), delegate)
    return DelegatedGrantOut(token=token, expires_at=expires, scope=list(delegate.scopes), audience=DELEGATED_AUDIENCE)


@router.post("/investigations", response_model=DelegatedAccepted, status_code=202)
def investigate(body: DelegatedInvestigationIn, request: Request, principal: DelegatedPrincipal) -> DelegatedAccepted:
    assert principal.customer_id is not None
    if body.conversation_id:
        conversation_id = owned_conversation(body.conversation_id, principal).id
    else:
        conversation_id = str(uuid.uuid4())
        with session_scope() as s:
            s.add(Conversation(id=conversation_id, customer_id=principal.customer_id))
    run_id = start_run(request, principal, conversation_id, body.message)
    return DelegatedAccepted(run_id=run_id, conversation_id=conversation_id)
