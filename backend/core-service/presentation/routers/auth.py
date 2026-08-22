"""``/api/v1/auth`` — login, identity, and API key lifecycle.

Four routes, and the interesting property is what they do **not** do:

* No route accepts a ``tenant_id``. Login produces one; every other
  route reads it from the verified identity. There is no parameter,
  body field or header a caller can set to change tenant.
* No route returns a stored secret. ``POST /api-keys`` returns the one
  it just generated and then forgets it; ``GET /api-keys`` has no field
  that could hold one.
* No route implements its own authorization. ``CurrentIdentity`` is the
  same dependency every other router uses, and the role check lives in
  the use case — ``identity.require_role(Role.ADMIN)`` — exactly where
  ``SubmitScan`` and ``QueryFindingsPage`` put theirs. A second
  enforcement style in one codebase is how one of them ends up
  forgotten.

Login is the only unauthenticated route here, and it is the only one
that can be, by definition.
"""

from __future__ import annotations

import logging
from typing import Annotated

from fastapi import APIRouter, Path, Request, status

from application.ports.auth import (
    AuthenticationError,
    AuthorizationError,
    Role,
)
from domain.identity.models import ApiKey
from presentation.dependencies import CurrentIdentity
from presentation.errors import ApiError, ErrorCode, not_found
from presentation.schemas import (
    ApiKeyCreatedResponse,
    ApiKeyCreateRequest,
    ApiKeyResource,
    ErrorEnvelope,
    IdentityResponse,
    LoginRequest,
    LoginResponse,
)

_logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["auth"])

_ERROR_RESPONSES: dict[int | str, dict] = {
    401: {"model": ErrorEnvelope, "description": "Missing or invalid credentials."},
    403: {"model": ErrorEnvelope, "description": "Authenticated, but lacking the required role."},
    422: {"model": ErrorEnvelope, "description": "Malformed request body."},
}


def _api_key_resource(key: ApiKey) -> ApiKeyResource:
    return ApiKeyResource(
        id=key.id,
        name=key.name,
        key_prefix=key.key_prefix,
        roles=sorted(key.roles),
        created_at=key.created_at,
        created_by=key.created_by,
        expires_at=key.expires_at,
        last_used_at=key.last_used_at,
        revoked_at=key.revoked_at,
        revoked=key.is_revoked,
    )


def _use_case(request: Request, name: str):
    use_case = getattr(request.app.state, name, None)
    if use_case is None:
        raise ApiError(
            code=ErrorCode.SERVICE_UNAVAILABLE,
            message="this deployment does not have authentication configured",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return use_case


# ---------------------------------------------------------------------
# Human login
# ---------------------------------------------------------------------


@router.post(
    "/login",
    response_model=LoginResponse,
    responses={
        401: {"model": ErrorEnvelope, "description": "Invalid email or password."},
        422: {"model": ErrorEnvelope, "description": "Malformed request body."},
    },
    summary="Exchange email and password for a bearer token",
    description=(
        "Returns the same bearer token every other route already accepts.\n\n"
        "**The 401 is deliberately uninformative.** Unknown address, wrong "
        "password and deactivated account all return the identical response, "
        "because distinguishing them lets an attacker enumerate valid "
        "addresses. The real reason is recorded in the audit trail."
    ),
)
def login(request: Request, body: LoginRequest) -> LoginResponse:
    authenticate = _use_case(request, "authenticate_user")
    try:
        result = authenticate.execute(email=body.email, password=body.password)
    except AuthenticationError as exc:
        # `exc.reason` is logged, never returned. See the endpoint
        # description for why.
        _logger.info("login_failed reason=%s", exc.reason)
        raise ApiError(
            code=ErrorCode.AUTHENTICATION_ERROR,
            message="invalid email or password",
            status_code=status.HTTP_401_UNAUTHORIZED,
        ) from exc

    return LoginResponse(
        access_token=result.token.access_token,
        token_type=result.token.token_type,
        expires_in=result.token.expires_in,
        user_id=result.user_id,
        email=result.email,
        tenant_id=str(result.tenant_id),
        roles=sorted(role.value for role in result.roles),
    )


# ---------------------------------------------------------------------
# Who am I
# ---------------------------------------------------------------------


@router.get(
    "/me",
    response_model=IdentityResponse,
    responses=_ERROR_RESPONSES,
    summary="The identity behind the presented credential",
    description=(
        "Works for a bearer token and for an `X-API-Key` alike — both resolve "
        "to the same identity type, so this route needs no branching.\n\n"
        "For an API key the `subject` is `api-key:<id>` and `email` is null: "
        "there is no user behind a machine credential, and inventing one would "
        "put a false actor in the audit trail."
    ),
)
def me(identity: CurrentIdentity) -> IdentityResponse:
    return IdentityResponse(
        subject=identity.subject,
        tenant_id=str(identity.tenant_id),
        roles=sorted(role.value for role in identity.roles),
        auth_method=identity.auth_method.value,
        expires_at=identity.expires_at,
        # Only a human session carries one, and it is already on the
        # identity's subject for JWTs issued by login. Left null rather
        # than re-reading the user, which would add a database round trip
        # to every call of a route whose purpose is to be cheap.
        email=None,
    )


# ---------------------------------------------------------------------
# API keys
# ---------------------------------------------------------------------


@router.post(
    "/api-keys",
    response_model=ApiKeyCreatedResponse,
    status_code=status.HTTP_201_CREATED,
    responses=_ERROR_RESPONSES,
    summary="Create an API key",
    description=(
        "Requires the `admin` role: a key is a durable credential, and minting "
        "one is a higher authority than using it.\n\n"
        "**The full secret is returned once, in this response, and never "
        "again.** The server stores only a hash and the public prefix.\n\n"
        "The key is created in the caller's own tenant, with the caller's own "
        "roles unless narrower ones are given. It can never be granted a role "
        "the caller does not hold."
    ),
)
def create_api_key(
    request: Request, identity: CurrentIdentity, body: ApiKeyCreateRequest
) -> ApiKeyCreatedResponse:
    create = _use_case(request, "create_api_key")

    roles: frozenset[Role] | None = None
    if body.roles is not None:
        known = {role.value: role for role in Role}
        unknown = sorted(set(body.roles) - set(known))
        if unknown:
            raise ApiError(
                code=ErrorCode.VALIDATION_ERROR,
                message=f"unknown roles: {unknown}",
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )
        roles = frozenset(known[value] for value in body.roles)

    try:
        created = create.execute(
            identity=identity,
            name=body.name,
            roles=roles,
            expires_at=body.expires_at,
        )
    except AuthorizationError as exc:
        raise ApiError(
            code=ErrorCode.AUTHORIZATION_ERROR,
            message=str(exc),
            status_code=status.HTTP_403_FORBIDDEN,
        ) from exc

    key = created.api_key
    return ApiKeyCreatedResponse(
        id=key.id,
        name=key.name,
        key=created.secret,
        key_prefix=key.key_prefix,
        roles=sorted(key.roles),
        created_at=key.created_at,
        expires_at=key.expires_at,
    )


@router.get(
    "/api-keys",
    response_model=list[ApiKeyResource],
    responses=_ERROR_RESPONSES,
    summary="List this tenant's API keys",
    description=(
        "Metadata only — the response schema has no field capable of carrying "
        "a secret.\n\n"
        "Revoked and expired keys are included. An operator auditing who can "
        "reach the platform needs to see what was withdrawn and when, not only "
        "what currently works."
    ),
)
def list_api_keys(request: Request, identity: CurrentIdentity) -> list[ApiKeyResource]:
    keys = _use_case(request, "list_api_keys").execute(identity=identity)
    return [_api_key_resource(key) for key in keys]


@router.delete(
    "/api-keys/{key_id}",
    response_model=ApiKeyResource,
    responses={
        **_ERROR_RESPONSES,
        404: {"model": ErrorEnvelope, "description": "No such key in this tenant."},
    },
    summary="Revoke an API key",
    description=(
        "Revocation is immediate and permanent — the key cannot be "
        "reactivated, and a replacement must be created.\n\n"
        "A key belonging to another tenant returns **404**, byte-identical to "
        "one that does not exist, so key ids cannot be probed across tenants."
    ),
)
def revoke_api_key(
    request: Request,
    identity: CurrentIdentity,
    key_id: Annotated[str, Path(description="The key's id, from the list endpoint.")],
) -> ApiKeyResource:
    revoked = _use_case(request, "revoke_api_key").execute(identity=identity, key_id=key_id)
    if revoked is None:
        raise not_found("api key")
    return _api_key_resource(revoked)


__all__ = ["router"]
