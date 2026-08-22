"""Human login: email + password → the existing JWT.

This use case does exactly one new thing — check a password — and then
hands off to the ``TokenIssuer`` that already exists. It does not know
what a JWT is, does not choose an algorithm, and does not build a
response body. The token it returns is the same ``IssuedToken`` the
system already mints.

## Why the failure path is shaped the way it is

Every failure raises the same ``InvalidCredentials`` with the same
client-visible message. Unknown email, wrong password, deactivated
account: one answer. Anything else is an account-enumeration oracle —
"this address has no account here" is information an attacker wants and
a legitimate user does not need at a login prompt.

The *reason* is still recorded, in the exception's ``reason`` field and
in the audit event. Operators can tell the cases apart; the network
cannot.

## Timing

A missing user still costs one password verification, against a dummy
hash. Without it, "no such user" returns in microseconds while "wrong
password" takes ~50ms of Argon2, and the difference is measurable over
a few hundred requests — which turns the careful message design above
into decoration.
"""

from __future__ import annotations

from dataclasses import dataclass

from application.ports.audit import AuditRecorder
from application.ports.auth import (
    AuthenticationError,
    InvalidCredentials,
    IssuedToken,
    PasswordHasher,
    Role,
    TokenIssuer,
    TokenRequest,
    UserRepository,
)
from application.ports.system import Clock
from domain.audit.models import AuditAction
from domain.identity.models import User
from domain.shared.identifiers import TenantId

#: A real Argon2id hash of a value no password can be. Verified against
#: when the email is unknown, purely so the response time matches the
#: known-email path. Its plaintext is irrelevant and intentionally not
#: recorded anywhere.
_DUMMY_HASH = (
    "$argon2id$v=19$m=65536,t=3,p=4"
    "$c29tZXNhbHRzb21lc2FsdA$RdescudvJCsgt3ub+b+dWRWJTmaaJObG"
)


@dataclass(frozen=True, slots=True)
class LoginResult:
    """What a successful login produces.

    Carries the identity facts the caller needs for `/auth/me`-style
    responses so the API does not have to re-read the user, and the
    token itself. Never the password, never the hash.
    """

    token: IssuedToken
    user_id: str
    email: str
    tenant_id: TenantId
    roles: frozenset[Role]


class AuthenticateUser:
    """`POST /api/v1/auth/login`."""

    def __init__(
        self,
        *,
        users: UserRepository,
        passwords: PasswordHasher,
        token_issuer: TokenIssuer,
        clock: Clock,
        audit: AuditRecorder | None = None,
        token_lifetime_seconds: int = 3600,
    ) -> None:
        self._users = users
        self._passwords = passwords
        self._token_issuer = token_issuer
        self._clock = clock
        self._audit = audit
        self._token_lifetime_seconds = token_lifetime_seconds

    def execute(self, *, email: str, password: str) -> LoginResult:
        """Authenticate, or raise ``InvalidCredentials``."""

        if not isinstance(email, str) or not isinstance(password, str):
            raise InvalidCredentials("email and password must be strings")

        normalized = email.strip().lower()
        user = self._users.find_by_email(normalized)

        if user is None:
            # Spend the time anyway (see module docstring), then fail.
            self._passwords.verify(password=password, encoded_hash=_DUMMY_HASH)
            self._record_failure(email=normalized, reason="no such user")
            raise InvalidCredentials("invalid email or password")

        if not self._passwords.verify(password=password, encoded_hash=user.password_hash):
            self._record_failure(
                email=normalized, reason="password mismatch", tenant_id=user.tenant_id
            )
            raise InvalidCredentials("invalid email or password")

        if not user.is_active:
            # Checked AFTER the password on purpose. Checking first would
            # let anyone learn that a given address belongs to a disabled
            # account without knowing its password.
            self._record_failure(
                email=normalized, reason="account inactive", tenant_id=user.tenant_id
            )
            raise InvalidCredentials("invalid email or password")

        # Transparent upgrade: the user just proved knowledge of the
        # password, so this is the only moment a stronger hash can be
        # computed without asking them to do anything.
        if self._passwords.needs_rehash(user.password_hash):
            self._users.update_password_hash(
                user_id=user.id, password_hash=self._passwords.hash(password)
            )

        token = self._token_issuer.issue(
            TokenRequest(
                subject=user.id,
                tenant_id=user.tenant_id,
                roles=_to_roles(user),
                lifetime_seconds=self._token_lifetime_seconds,
            )
        )
        self._record(
            tenant_id=user.tenant_id,
            subject=user.id,
            action=AuditAction.LOGIN_SUCCEEDED,
            metadata={"email": user.email, "auth_method": "jwt"},
        )
        return LoginResult(
            token=token,
            user_id=user.id,
            email=user.email,
            tenant_id=user.tenant_id,
            roles=_to_roles(user),
        )

    # -- audit ---------------------------------------------------------

    def _record_failure(
        self, *, email: str, reason: str, tenant_id: TenantId | None = None
    ) -> None:
        """Record the failure with its real cause.

        The cause goes in the audit trail, not in the response — an
        operator investigating credential stuffing needs to distinguish
        "unknown address" from "wrong password", and that distinction is
        exactly what must not reach the client.

        When the email is unknown there is no tenant to scope the event
        to, so it is attributed to the reserved ``unknown`` tenant rather
        than guessed or dropped. Dropping it would make the most
        interesting case — probing for valid addresses — the one case
        that leaves no trace.
        """

        self._record(
            tenant_id=tenant_id or TenantId("unknown"),
            subject=email,
            action=AuditAction.LOGIN_FAILED,
            metadata={"email": email, "reason": reason},
        )

    def _record(self, *, tenant_id: TenantId, subject: str, action: AuditAction, metadata: dict) -> None:
        if self._audit is None:
            return
        self._audit.record(
            tenant_id=tenant_id,
            actor_subject=subject,
            action=action,
            resource_type="user",
            metadata=metadata,
        )


def _to_roles(user: User) -> frozenset[Role]:
    """Map stored role strings onto the existing ``Role`` enum.

    Unknown values are dropped rather than rejected: a role removed from
    the enum should degrade a user's access, not lock them out of a
    system they are legitimately registered in. A user left with no
    recognised role can authenticate and will simply fail every
    ``require_role`` check, which is the safe direction.
    """

    known = {role.value: role for role in Role}
    return frozenset(known[value] for value in user.roles if value in known)


__all__ = ["AuthenticateUser", "AuthenticationError", "LoginResult"]
