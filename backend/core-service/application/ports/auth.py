"""Authentication and authorization ports (Phase 5, §13).

The use cases below the API need to know *who is asking* and *for which
tenant*. They must not need to know that the answer arrived in a JWT, or
that the JWT was RS256, or that PyJWT parsed it. That is the entire
purpose of this module: ``AuthenticatedIdentity`` is the only thing the
application layer ever sees, and swapping JWT for mTLS or an opaque
session token later would not change a single use case.

The security-critical rule lives here rather than in a router:

    The tenant comes from the VERIFIED token. Never from a query
    parameter, a header, a path segment, or a request body.

``AuthenticatedIdentity`` is constructed only by a ``TokenVerifier``
implementation, which means the only way to obtain one is to have
verified a signature. A route handler cannot fabricate an identity
without deliberately importing this class and constructing it by hand,
which is visible in review.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime
from enum import Enum
from typing import TYPE_CHECKING, Any, Mapping

from domain.shared.identifiers import TenantId


class AuthenticationError(Exception):
    """The caller could not be authenticated: missing, malformed,
    expired, or improperly signed credentials. Maps to HTTP 401.

    Carries a ``reason`` for logging that is deliberately NOT the
    message returned to the client — telling an attacker whether a token
    failed on signature versus expiry versus audience is free
    reconnaissance.
    """

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


class AuthorizationError(Exception):
    """The caller is authenticated but lacks the required role.
    Maps to HTTP 403.
    """


class Role(str, Enum):
    """The closed role vocabulary.

    Small on purpose. Phase 5's brief (§27) explicitly defers full RBAC,
    so this covers only what the API actually enforces today: who may
    read platform data, and who may cause a scan to run. Anything finer
    would be speculative.
    """

    #: Read platform data: findings, scores, scans. What the AI Service
    #: and the dashboard need.
    READER = "reader"
    #: Trigger scans. Separated from READER because starting a scan
    #: spends real money and hits real cloud APIs.
    SCANNER = "scanner"
    #: Administrative operations. Reserved; no endpoint requires it yet.
    ADMIN = "admin"


class AuthMethod(str, Enum):
    """How the caller proved who they are.

    Recorded on the identity so audit and logs can answer "was that a
    human or a CI job?" — a question that matters when a key leaks and
    somebody has to work out what it touched.

    It is metadata, **not** a permission input. Nothing branches on it
    to grant access: an API key with the ``scanner`` role can do exactly
    what a JWT with the ``scanner`` role can do, no more and no less.
    Authorising differently by credential kind would be a second
    authorization system, which is the thing this design most wants to
    avoid.
    """

    JWT = "jwt"
    API_KEY = "api_key"


@dataclass(frozen=True, slots=True)
class AuthenticatedIdentity:
    """A verified caller.

    Obtainable only from a ``TokenVerifier`` or an ``ApiKeyVerifier``, so
    possessing one is proof that a credential was checked.

    **Both credential kinds converge here.** A JWT and an API key
    produce the same type, with the same fields, consumed by the same
    ``require_role`` dependency and the same tenant-scoped queries.
    Downstream code cannot tell them apart unless it deliberately reads
    ``auth_method``, and nothing in the application layer does.
    """

    subject: str
    tenant_id: TenantId
    roles: frozenset[Role]
    issuer: str
    audience: str
    expires_at: datetime
    #: The token's own id (``jti``), when present. Recorded in audit
    #: events so a specific credential can be traced, WITHOUT storing
    #: the token itself.
    token_id: str | None = None
    #: Additive with a default, so every existing construction site and
    #: every existing test keeps working unchanged.
    auth_method: AuthMethod = AuthMethod.JWT

    def has_role(self, role: Role) -> bool:
        # ADMIN deliberately does NOT imply the other roles. Implicit
        # role inheritance is how an "admin" quietly gains a capability
        # nobody granted; if an admin needs to read findings, the token
        # says so.
        return role in self.roles

    def require_role(self, role: Role) -> None:
        """Raise ``AuthorizationError`` unless the caller holds ``role``."""

        if not self.has_role(role):
            raise AuthorizationError(
                f"this operation requires the '{role.value}' role"
            )


@dataclass(frozen=True, slots=True)
class TokenRequest:
    """What to mint a token for.

    ``tenant_id`` is supplied by the *issuer's* caller — a trusted,
    server-side path (client-credentials validation) — never by an
    end user asking for a token for an arbitrary tenant.
    """

    subject: str
    tenant_id: TenantId
    roles: frozenset[Role]
    #: Lifetime in seconds. Bounded by the implementation; a token that
    #: never expires is a permanent credential.
    lifetime_seconds: int = 3600


@dataclass(frozen=True, slots=True)
class IssuedToken:
    """A minted token and the metadata a client needs to use it."""

    access_token: str
    token_type: str
    expires_in: int
    expires_at: datetime
    token_id: str

    def __repr__(self) -> str:  # pragma: no cover - trivial, security-relevant
        # The token is a bearer credential: anything holding it can act
        # as the subject. Keeping it out of reprs keeps it out of
        # tracebacks and debug logs, which is where credentials usually
        # escape.
        return (
            f"IssuedToken(token_type={self.token_type!r}, expires_in={self.expires_in}, "
            f"token_id={self.token_id!r}, access_token=<redacted>)"
        )


class TokenVerifier(ABC):
    """Port: turn a raw credential into a verified identity."""

    @abstractmethod
    def verify(self, raw_token: str) -> AuthenticatedIdentity:
        """Verify signature, issuer, audience, expiry and required
        claims, and return the identity.

        Raises ``AuthenticationError`` on ANY failure. Implementations
        must not return a partially-trusted identity, and must not fall
        back to an unverified decode.
        """


class TokenIssuer(ABC):
    """Port: mint credentials.

    Separate from ``TokenVerifier`` because the two have very different
    blast radii — verification needs only the public key, issuance needs
    the private one. A deployment that only verifies (an external IdP
    signs) implements one and not the other.
    """

    @abstractmethod
    def issue(self, request: TokenRequest) -> IssuedToken:
        """Mint a signed token."""

    @abstractmethod
    def public_jwks(self) -> Mapping[str, Any]:
        """The public verification keys, in JWKS form.

        Published so the AI Service can verify tokens offline without
        calling Core on every request, and so key rotation does not
        require redeploying consumers. Must NEVER include private key
        material — implementations are expected to derive this from the
        public key only.
        """


class InvalidCredentials(AuthenticationError):
    """Email/password did not match, or the account is inactive.

    A subclass rather than a distinct type so every existing handler
    that catches ``AuthenticationError`` renders it as the same generic
    401. That genericity is the security property: the response must not
    reveal whether the email exists, whether the password was wrong, or
    whether the account is disabled — each of those is a free oracle for
    account enumeration.
    """


class PasswordHasher(ABC):
    """Port: hash and verify passwords.

    A port because the algorithm is a deployment concern with a
    deliberate migration path — parameters get stronger over time, and
    ``needs_rehash`` exists so tightening them does not require a
    password reset for every user.
    """

    @abstractmethod
    def hash(self, password: str) -> str:
        """Return an encoded hash, salt included.

        Implementations must use a memory-hard KDF. A general-purpose
        digest (SHA-256, even salted) is not acceptable here: it is fast
        by design, and fast is precisely wrong for a secret with human
        entropy behind it.
        """

    @abstractmethod
    def verify(self, *, password: str, encoded_hash: str) -> bool:
        """Constant-time-ish verification. Never raises on a mismatch —
        a mismatch is a normal outcome, not an error."""

    @abstractmethod
    def needs_rehash(self, encoded_hash: str) -> bool:
        """True when the hash was made with weaker parameters than the
        current policy, so the caller can transparently upgrade it on
        the next successful login."""


class ApiKeyHasher(ABC):
    """Port: hash and verify API key secrets.

    Separate from ``PasswordHasher``, and the separation is the point.
    An API key is 256 bits of CSPRNG output; a password is whatever a
    human typed. Brute-forcing the former is infeasible regardless of
    the hash function, so a fast digest is correct — and necessary,
    because this runs on **every request**, where a memory-hard KDF
    would add tens of milliseconds and a trivial denial-of-service
    surface.

    Two ports rather than one, so nobody can reach for the fast one to
    "speed up login".
    """

    @abstractmethod
    def hash(self, secret: str) -> str:
        """Deterministic — the same secret must hash to the same value,
        because lookup is by hash."""

    @abstractmethod
    def verify(self, *, secret: str, stored_hash: str) -> bool:
        """Constant-time comparison."""


class UserRepository(ABC):
    """Port: read users. Deliberately read-only.

    User provisioning is not part of this MVP: there is no
    self-registration endpoint and no password-reset flow, so nothing in
    the API creates or mutates a user. Accounts are seeded operationally.
    Adding write methods here would advertise a capability the API does
    not expose.
    """

    @abstractmethod
    def find_by_email(self, email: str) -> "User | None":
        """Look up by normalized email, across all tenants.

        Across tenants because at login there is no authenticated tenant
        yet — the tenant is a *result* of authentication, never an input
        to it. This is the one place in the system that legitimately
        queries without a tenant scope, which is why it is a dedicated
        method rather than a general filter.
        """

    @abstractmethod
    def update_password_hash(self, *, user_id: str, password_hash: str) -> None:
        """Replace a user's stored hash.

        Exists solely for transparent rehashing after a successful login
        when ``PasswordHasher.needs_rehash`` is true. Not a
        password-change endpoint — the caller already proved knowledge of
        the current password.
        """


class ApiKeyRepository(ABC):
    """Port: persist and query API keys."""

    @abstractmethod
    def create(self, api_key: "ApiKey") -> None:
        """Store a new key. The full secret is never passed here — only
        the entity, which holds a hash."""

    @abstractmethod
    def list_for_tenant(self, tenant_id: TenantId) -> "tuple[ApiKey, ...]":
        """Every key for one tenant, newest first, including revoked and
        expired ones — an operator auditing access needs to see what was
        withdrawn, not just what remains."""

    @abstractmethod
    def find_by_prefix(self, key_prefix: str) -> "ApiKey | None":
        """Look up by the public prefix.

        Lookup is by prefix rather than by hashing the presented secret
        and matching, because the prefix is indexable and the hash
        comparison then happens once, in constant time, against exactly
        one candidate. Scanning every key's hash would be both slower
        and a timing oracle.
        """

    @abstractmethod
    def get(self, *, tenant_id: TenantId, key_id: str) -> "ApiKey | None":
        """Fetch one key **within a tenant**.

        Tenant-scoped on purpose: revoking by id must not be able to
        reach another tenant's key. Same reasoning as every other
        tenant-scoped query in the system.
        """

    @abstractmethod
    def save(self, api_key: "ApiKey") -> None:
        """Persist a mutated key — revocation, or a ``last_used_at``
        advance."""


class ApiKeyVerifier(ABC):
    """Port: turn a raw API key into a verified identity.

    The mirror of ``TokenVerifier``, returning the **same**
    ``AuthenticatedIdentity``. That is the convergence requirement made
    structural: there is no ``ApiKeyIdentity`` type for a route to
    accidentally accept, because there is nothing else to return.
    """

    @abstractmethod
    def verify(self, raw_key: str) -> AuthenticatedIdentity:
        """Verify the key exists, is not revoked and is not expired.

        Raises ``AuthenticationError`` on any failure, with a specific
        ``reason`` for the log and nothing specific for the client.
        """


if TYPE_CHECKING:  # pragma: no cover - import cycle avoidance
    from domain.identity.models import ApiKey, User
