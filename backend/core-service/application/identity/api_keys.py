"""API key lifecycle: create, list, revoke — and authenticate with one.

## The secret exists in exactly one place, once

``CreateApiKey`` generates a secret, hands the caller a
``CreatedApiKey`` containing it, and stores only a hash. Nothing else in
the system can produce that string again: not the repository, not the
entity, not the list endpoint. If the operator loses it, the key is
dead and a new one must be issued — which is the correct trade and the
reason the creation response says so.

## Why lookup is by prefix

The presented key is ``ciq_live_<secret>``; its first characters form
the ``key_prefix``, which is stored in the clear and indexed. Verifying
means: parse the prefix, fetch the single candidate, compare hashes in
constant time. The alternative — hashing the presented secret and
searching — needs a scan over every key in the table and leaks timing
proportional to how far down the match sits.

## Convergence

``ApiKeyAuthenticator`` returns ``AuthenticatedIdentity``. The same type
``JwtTokenVerifier`` returns, consumed by the same ``require_role``
dependency, scoping the same tenant-filtered queries. There is no
second identity type and no second authorization path.
"""

from __future__ import annotations

import secrets
from dataclasses import dataclass
from datetime import datetime, timezone

from application.ports.audit import AuditRecorder
from application.ports.auth import (
    ApiKeyHasher,
    ApiKeyRepository,
    ApiKeyVerifier,
    AuthenticatedIdentity,
    AuthenticationError,
    AuthMethod,
    AuthorizationError,
    Role,
)
from application.ports.system import Clock, IdGenerator
from domain.audit.models import AuditAction
from domain.identity.models import ApiKey
from domain.shared.identifiers import TenantId

#: Environment marker in the key. Only `live` is issued today; `test`
#: exists in the domain pattern so a future sandbox tier does not need a
#: format change (and therefore a re-issue of every key).
_ENVIRONMENT = "live"

#: 32 bytes from the OS CSPRNG, URL-safe base64 → ~43 characters. Far
#: beyond brute force, which is what makes a fast hash correct for
#: storage (see `ApiKeyHasher`).
_SECRET_BYTES = 32

#: How much of the secret becomes the public prefix. Long enough to be
#: unique in practice and to identify a key in a log line; short enough
#: that the prefix alone is worthless — 10 characters of base64 is ~60
#: bits, but the remaining ~200 bits are what authenticates.
_PREFIX_CHARS = 10


class InvalidApiKeyFormat(AuthenticationError):
    """The presented value is not shaped like an API key at all.

    A subclass of ``AuthenticationError`` so it renders as the same
    generic 401 — telling a caller "your key is malformed" versus "your
    key is unknown" is a small oracle, and there is no legitimate client
    that needs the distinction.
    """


@dataclass(frozen=True, slots=True)
class CreatedApiKey:
    """The one and only time the full secret is available.

    ``secret`` is present here and nowhere else — not on ``ApiKey``, not
    in the repository, not in any list response.
    """

    api_key: ApiKey
    secret: str

    def __repr__(self) -> str:  # pragma: no cover - trivial, security-relevant
        return f"CreatedApiKey(api_key={self.api_key!r}, secret=<redacted>)"


def _generate_secret() -> tuple[str, str]:
    """Return ``(full_key, key_prefix)``.

    ``secrets.token_urlsafe`` reads the OS CSPRNG. Never ``random`` —
    the stdlib's default generator is a Mersenne Twister whose state is
    recoverable from a few outputs, which for a credential means the
    next key is predictable.
    """

    body = secrets.token_urlsafe(_SECRET_BYTES)
    full = f"ciq_{_ENVIRONMENT}_{body}"
    prefix = f"ciq_{_ENVIRONMENT}_{body[:_PREFIX_CHARS]}"
    return full, prefix


def split_prefix(raw_key: str) -> str:
    """Extract the stored prefix from a presented key.

    Pure and total: it never raises, so a malformed key becomes a lookup
    miss rather than an exception path that behaves differently — and
    therefore times differently — from a wrong key.
    """

    parts = raw_key.split("_", 2)
    if len(parts) != 3 or parts[0] != "ciq":
        return ""
    return f"{parts[0]}_{parts[1]}_{parts[2][:_PREFIX_CHARS]}"


class CreateApiKey:
    """`POST /api/v1/auth/api-keys`."""

    def __init__(
        self,
        *,
        keys: ApiKeyRepository,
        hasher: ApiKeyHasher,
        clock: Clock,
        ids: IdGenerator,
        audit: AuditRecorder | None = None,
    ) -> None:
        self._keys = keys
        self._hasher = hasher
        self._clock = clock
        self._ids = ids
        self._audit = audit

    def execute(
        self,
        *,
        identity: AuthenticatedIdentity,
        name: str,
        roles: frozenset[Role] | None = None,
        expires_at: datetime | None = None,
    ) -> CreatedApiKey:
        """Mint a key for the **caller's own tenant**.

        There is no ``tenant_id`` parameter. The tenant comes from the
        verified identity, exactly as it does for every other write in
        this system, so a caller cannot mint a credential into a tenant
        they do not hold.

        ``roles`` defaults to the caller's own. A key cannot be granted
        privileges its creator lacks — that would be privilege
        escalation dressed as provisioning.
        """

        # Same enforcement point as SubmitScan and QueryFindingsPage:
        # the use case, not the router. Minting a durable credential is
        # a higher authority than using one.
        identity.require_role(Role.ADMIN)

        granted = roles if roles is not None else identity.roles
        excess = granted - identity.roles
        if excess:
            raise AuthorizationError(
                "cannot grant an API key roles the caller does not hold: "
                f"{sorted(r.value for r in excess)}"
            )

        full_secret, prefix = _generate_secret()
        now = self._clock.now()
        api_key = ApiKey(
            id=self._ids.new_id(),
            tenant_id=identity.tenant_id,
            name=name,
            key_prefix=prefix,
            secret_hash=self._hasher.hash(full_secret),
            roles=frozenset(role.value for role in granted),
            created_at=now,
            created_by=identity.subject,
            expires_at=expires_at,
        )
        self._keys.create(api_key)

        if self._audit is not None:
            self._audit.record(
                tenant_id=identity.tenant_id,
                actor_subject=identity.subject,
                action=AuditAction.API_KEY_CREATED,
                resource=api_key.id,
                resource_type="api_key",
                # The PREFIX, never the key. `key_prefix` also avoids the
                # audit model's credential-shaped-key guard, which would
                # reject a field literally named `key`.
                metadata={
                    "key_prefix": api_key.key_prefix,
                    "name": api_key.name,
                    "roles": sorted(api_key.roles),
                },
            )
        return CreatedApiKey(api_key=api_key, secret=full_secret)


class ListApiKeys:
    """`GET /api/v1/auth/api-keys` — metadata only, never a secret."""

    def __init__(self, *, keys: ApiKeyRepository) -> None:
        self._keys = keys

    def execute(self, *, identity: AuthenticatedIdentity) -> tuple[ApiKey, ...]:
        identity.require_role(Role.ADMIN)
        # Scoped by the VERIFIED tenant. There is no parameter to widen.
        return self._keys.list_for_tenant(identity.tenant_id)


class RevokeApiKey:
    """`DELETE /api/v1/auth/api-keys/{key_id}`."""

    def __init__(
        self,
        *,
        keys: ApiKeyRepository,
        clock: Clock,
        audit: AuditRecorder | None = None,
    ) -> None:
        self._keys = keys
        self._clock = clock
        self._audit = audit

    def execute(self, *, identity: AuthenticatedIdentity, key_id: str) -> ApiKey | None:
        """Revoke, or return ``None`` if this tenant has no such key.

        The lookup is tenant-scoped, so a key id belonging to another
        tenant is indistinguishable from one that does not exist — the
        same IDOR defence the findings routes use.
        """

        identity.require_role(Role.ADMIN)

        existing = self._keys.get(tenant_id=identity.tenant_id, key_id=key_id)
        if existing is None:
            return None

        revoked = existing.revoked(at=self._clock.now())
        if revoked is not existing:
            self._keys.save(revoked)
            if self._audit is not None:
                self._audit.record(
                    tenant_id=identity.tenant_id,
                    actor_subject=identity.subject,
                    action=AuditAction.API_KEY_REVOKED,
                    resource=revoked.id,
                    resource_type="api_key",
                    metadata={"key_prefix": revoked.key_prefix, "name": revoked.name},
                )
        return revoked


class ApiKeyAuthenticator(ApiKeyVerifier):
    """Turn ``X-API-Key: ciq_live_…`` into the shared identity.

    Lives in the application layer rather than infrastructure because it
    is policy, not mechanism: what makes a key acceptable (exists, not
    revoked, not expired) is a business rule, and the only infrastructure
    it touches is behind ports.
    """

    def __init__(
        self,
        *,
        keys: ApiKeyRepository,
        hasher: ApiKeyHasher,
        clock: Clock,
        audit: AuditRecorder | None = None,
        issuer: str = "complianceiq-core",
        audience: str = "complianceiq",
    ) -> None:
        self._keys = keys
        self._hasher = hasher
        self._clock = clock
        self._audit = audit
        self._issuer = issuer
        self._audience = audience

    def verify(self, raw_key: str) -> AuthenticatedIdentity:
        if not isinstance(raw_key, str) or not raw_key.strip():
            raise InvalidApiKeyFormat("empty API key")

        prefix = split_prefix(raw_key.strip())
        if not prefix:
            raise InvalidApiKeyFormat("API key is not in the expected format")

        api_key = self._keys.find_by_prefix(prefix)
        if api_key is None:
            self._reject(prefix=prefix, reason="unknown key")
            raise AuthenticationError("unknown API key")

        # Hash comparison happens even though the prefix already matched:
        # the prefix is public and guessable, and only this check proves
        # the caller holds the secret.
        if not self._hasher.verify(secret=raw_key.strip(), stored_hash=api_key.secret_hash):
            self._reject(prefix=prefix, reason="secret mismatch", tenant_id=api_key.tenant_id)
            raise AuthenticationError("API key secret does not match")

        now = self._clock.now()
        if not api_key.is_usable(now=now):
            reason = "revoked" if api_key.is_revoked else "expired"
            self._reject(prefix=prefix, reason=reason, tenant_id=api_key.tenant_id)
            raise AuthenticationError(f"API key is {reason}")

        # Best-effort: a failure to record usage must not fail the
        # request the caller is actually making.
        try:
            self._keys.save(api_key.used(at=now))
        except Exception:  # pragma: no cover - defensive
            pass

        return AuthenticatedIdentity(
            subject=f"api-key:{api_key.id}",
            tenant_id=api_key.tenant_id,
            roles=_to_roles(api_key.roles),
            issuer=self._issuer,
            audience=self._audience,
            # A key with no expiry still needs a concrete value here.
            # `datetime.max` would be a lie in a field consumers may
            # display, so the key's own expiry is used when set and a
            # far-future sentinel otherwise — documented rather than
            # disguised.
            expires_at=api_key.expires_at or _NO_EXPIRY,
            token_id=api_key.id,
            auth_method=AuthMethod.API_KEY,
        )

    def _reject(self, *, prefix: str, reason: str, tenant_id: TenantId | None = None) -> None:
        if self._audit is None:
            return
        self._audit.record(
            # An unknown prefix has no tenant. Same reasoning as a login
            # failure for an unknown email: attribute it rather than drop
            # it, so probing leaves a trace.
            tenant_id=tenant_id or TenantId("unknown"),
            actor_subject=prefix or "malformed",
            action=AuditAction.API_KEY_REJECTED,
            resource_type="api_key",
            metadata={"key_prefix": prefix, "reason": reason},
        )


#: Far enough out to be obviously sentinel, close enough to be a valid
#: timestamp in every consumer. Used only for keys with no expiry.
_NO_EXPIRY = datetime(2999, 12, 31, 23, 59, 59, tzinfo=timezone.utc)


def _to_roles(values: frozenset[str]) -> frozenset[Role]:
    known = {role.value: role for role in Role}
    return frozenset(known[value] for value in values if value in known)


__all__ = [
    "ApiKeyAuthenticator",
    "CreateApiKey",
    "CreatedApiKey",
    "InvalidApiKeyFormat",
    "ListApiKeys",
    "RevokeApiKey",
    "split_prefix",
]
