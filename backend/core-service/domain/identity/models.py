"""Who may call the API: human users and machine clients.

Two credential kinds, one identity. A ``User`` authenticates with email
and password and receives a short-lived JWT; an ``ApiKey`` authenticates
a machine directly on every request. Both resolve to the *existing*
``application.ports.auth.AuthenticatedIdentity`` — this module adds no
second identity abstraction and no second role vocabulary.

## What is deliberately not here

**Hashing.** Neither entity knows how its secret is hashed. ``User``
holds an opaque ``password_hash`` string and ``ApiKey`` an opaque
``secret_hash``; the algorithms live in ``infrastructure/auth/``. That
keeps Argon2 out of the domain and, more usefully, means changing the
algorithm is an infrastructure change with no domain edit.

**The secret itself.** Neither entity can hold one. ``ApiKey`` stores a
hash and a display prefix, and there is no field, property or method
that returns the full secret — it exists only in the creation response,
which is assembled in the application layer and never persisted.

## Roles

``Role`` is imported from the application port rather than redeclared.
That is an inward dependency from domain to application, which the
architecture forbids, so instead these entities carry roles as a
``frozenset[str]`` of role *values* and the application layer maps them.
Ugly in one place, correct everywhere else — the alternative is two role
enums that drift.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, replace
from datetime import datetime

from domain.shared.errors import DomainError
from domain.shared.identifiers import TenantId
from domain.shared.temporal import is_timezone_aware


class InvalidUser(DomainError):
    """A ``User`` was constructed with incoherent data."""


class InvalidApiKey(DomainError):
    """An ``ApiKey`` was constructed with incoherent data."""


#: Deliberately permissive. Email validation by regex is a well-known
#: trap — every "strict" pattern rejects addresses that are legal under
#: RFC 5321 — so this checks the shape a typo would break and nothing
#: more. The authoritative check is whether mail is deliverable, which
#: this system does not do.
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

#: What a key's public half looks like: `ciq_live_` plus the first few
#: characters of the secret. Enough to identify a key in a list or a log
#: line, far too little to authenticate with.
KEY_PREFIX_PATTERN = re.compile(r"^ciq_(live|test)_[A-Za-z0-9_-]{6,16}$")


def _normalize_email(value: str) -> str:
    """Lowercase and strip.

    Case-insensitive because users type their address inconsistently and
    a login that fails on ``Alice@`` versus ``alice@`` is a support
    ticket, not a security control. Normalised at construction so the
    uniqueness constraint and the lookup agree — if only the lookup
    lowercased, two accounts could exist for one address.
    """

    return value.strip().lower()


@dataclass(frozen=True, slots=True)
class User:
    """A human account, scoped to exactly one tenant.

    One tenant, not many. A user who belongs to several tenants would
    need a tenant selector at login, which means a client-supplied
    tenant on the authentication path — the precise thing the API's
    isolation model refuses. Multi-tenant humans get one account per
    tenant.
    """

    id: str
    tenant_id: TenantId
    email: str
    #: Opaque. The domain never inspects, compares or generates this.
    password_hash: str
    roles: frozenset[str]
    created_at: datetime
    is_active: bool = True

    def __post_init__(self) -> None:
        if not isinstance(self.id, str) or not self.id.strip():
            raise InvalidUser("id must be a non-blank string")
        if not isinstance(self.tenant_id, TenantId):
            raise InvalidUser("tenant_id must be a TenantId")

        normalized = _normalize_email(self.email) if isinstance(self.email, str) else ""
        if not _EMAIL.match(normalized):
            raise InvalidUser("email must look like an email address")
        object.__setattr__(self, "email", normalized)

        if not isinstance(self.password_hash, str) or not self.password_hash.strip():
            raise InvalidUser("password_hash must be a non-blank string")
        # A hash that looks like a password is a plaintext password.
        # Cheap structural check: every hash format this system accepts
        # is prefixed (`$argon2id$…`), and no plausible password is.
        if not self.password_hash.startswith("$"):
            raise InvalidUser(
                "password_hash does not look like a hash; refusing to store what may be a plaintext password"
            )

        if not isinstance(self.roles, frozenset) or not self.roles:
            raise InvalidUser("roles must be a non-empty frozenset")
        for role in self.roles:
            if not isinstance(role, str) or not role.strip():
                raise InvalidUser("every role must be a non-blank string")

        if not isinstance(self.created_at, datetime) or not is_timezone_aware(self.created_at):
            raise InvalidUser("created_at must be a timezone-aware datetime")
        if not isinstance(self.is_active, bool):
            raise InvalidUser("is_active must be a bool")

    def __repr__(self) -> str:  # pragma: no cover - trivial, security-relevant
        # No password_hash. It is not a plaintext password, but it is
        # offline-crackable material and tracebacks travel.
        return f"User(id={self.id!r}, tenant_id={self.tenant_id!r}, email={self.email!r})"


@dataclass(frozen=True, slots=True)
class ApiKey:
    """A machine credential, scoped to exactly one tenant.

    Long-lived by nature, which is what makes the lifecycle fields load
    bearing rather than decorative: a key that cannot be revoked or
    expired is a permanent grant, and ``revoked_at``/``expires_at`` are
    the only things standing between a leaked key and indefinite access.
    """

    id: str
    tenant_id: TenantId
    name: str
    #: The public half — safe to list, safe to log, useless to an
    #: attacker. This is what identifies a key everywhere except the one
    #: response that returns the secret.
    key_prefix: str
    #: Opaque, like ``User.password_hash``.
    secret_hash: str
    roles: frozenset[str]
    created_at: datetime
    #: Subject that created it, for the audit trail.
    created_by: str
    expires_at: datetime | None = None
    last_used_at: datetime | None = None
    revoked_at: datetime | None = None

    def __post_init__(self) -> None:
        if not isinstance(self.id, str) or not self.id.strip():
            raise InvalidApiKey("id must be a non-blank string")
        if not isinstance(self.tenant_id, TenantId):
            raise InvalidApiKey("tenant_id must be a TenantId")
        if not isinstance(self.name, str) or not self.name.strip():
            raise InvalidApiKey("name must be a non-blank string")
        if len(self.name) > 128:
            raise InvalidApiKey("name must be 128 characters or fewer")

        if not isinstance(self.key_prefix, str) or not KEY_PREFIX_PATTERN.match(self.key_prefix):
            raise InvalidApiKey(
                "key_prefix must look like 'ciq_live_<chars>'; it is the public half of the key"
            )
        if not isinstance(self.secret_hash, str) or not self.secret_hash.strip():
            raise InvalidApiKey("secret_hash must be a non-blank string")
        # The guard that matters: a full key stored where a hash belongs.
        if self.secret_hash.startswith("ciq_"):
            raise InvalidApiKey(
                "secret_hash holds what looks like a full API key; the secret must never be stored"
            )

        if not isinstance(self.roles, frozenset) or not self.roles:
            raise InvalidApiKey("roles must be a non-empty frozenset")
        for role in self.roles:
            if not isinstance(role, str) or not role.strip():
                raise InvalidApiKey("every role must be a non-blank string")

        if not isinstance(self.created_by, str) or not self.created_by.strip():
            raise InvalidApiKey("created_by must be a non-blank string")

        for name in ("created_at",):
            value = getattr(self, name)
            if not isinstance(value, datetime) or not is_timezone_aware(value):
                raise InvalidApiKey(f"{name} must be a timezone-aware datetime")
        for name in ("expires_at", "last_used_at", "revoked_at"):
            value = getattr(self, name)
            if value is not None and (
                not isinstance(value, datetime) or not is_timezone_aware(value)
            ):
                raise InvalidApiKey(f"{name} must be None or a timezone-aware datetime")

        if self.expires_at is not None and self.expires_at <= self.created_at:
            raise InvalidApiKey("expires_at must be after created_at")

    @property
    def is_revoked(self) -> bool:
        return self.revoked_at is not None

    def is_expired(self, *, now: datetime) -> bool:
        """A key with no ``expires_at`` never expires — see ``is_usable``."""

        return self.expires_at is not None and now >= self.expires_at

    def is_usable(self, *, now: datetime) -> bool:
        """The single question the authenticator asks.

        One method rather than three checks at the call site, because a
        call site that forgets one of them authenticates a revoked key
        and nothing fails visibly.

        Note that a key with ``expires_at=None`` is permitted and never
        expires. That is a real risk and a deliberate one: CI systems
        need credentials that outlive a rotation window, and forcing an
        expiry that operators then set to ten years is worse theatre
        than an explicit null. Revocation is the control that always
        works.
        """

        return not self.is_revoked and not self.is_expired(now=now)

    def revoked(self, *, at: datetime) -> "ApiKey":
        """Return a revoked copy. Idempotent: re-revoking keeps the
        original timestamp, so the audit trail shows when access was
        actually withdrawn rather than when someone last clicked."""

        if self.is_revoked:
            return self
        return replace(self, revoked_at=at)

    def used(self, *, at: datetime) -> "ApiKey":
        """Return a copy with ``last_used_at`` advanced."""

        return replace(self, last_used_at=at)

    def __repr__(self) -> str:  # pragma: no cover - trivial, security-relevant
        return (
            f"ApiKey(id={self.id!r}, tenant_id={self.tenant_id!r}, name={self.name!r}, "
            f"key_prefix={self.key_prefix!r}, revoked={self.is_revoked})"
        )


__all__ = [
    "ApiKey",
    "InvalidApiKey",
    "InvalidUser",
    "KEY_PREFIX_PATTERN",
    "User",
]
