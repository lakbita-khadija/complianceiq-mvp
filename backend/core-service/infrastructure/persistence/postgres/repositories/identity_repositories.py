"""PostgreSQL adapters for the identity ports.

Small on purpose. Authentication reads one row by an indexed unique
column and occasionally writes one — there is no pagination, no
filtering vocabulary and no aggregation, so there is nothing here that
resembles the query repositories next door.

The one thing worth watching is tenant scoping, and it differs by
method deliberately:

* ``UserRepository.find_by_email`` is the **only** unscoped read in the
  system, because at login there is no authenticated tenant yet.
* ``ApiKeyRepository.find_by_prefix`` is also unscoped, for the same
  reason: the key *is* the credential being resolved.
* Everything else — listing, fetching by id, revoking — is
  tenant-scoped, because by then the caller is authenticated and a
  scoped query is the difference between revoking your own key and
  revoking somebody else's.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from application.ports.auth import ApiKeyRepository, UserRepository
from domain.identity.models import ApiKey, User
from domain.shared.identifiers import TenantId
from infrastructure.persistence.postgres.models.tables import (
    PostgresApiKeyModel,
    PostgresUserModel,
)


def user_to_domain(row: PostgresUserModel) -> User:
    return User(
        id=row.id,
        tenant_id=TenantId(row.tenant_id),
        email=row.email,
        password_hash=row.password_hash,
        roles=frozenset(row.roles or ()),
        created_at=row.created_at,
        is_active=row.is_active,
    )


def api_key_to_domain(row: PostgresApiKeyModel) -> ApiKey:
    return ApiKey(
        id=row.id,
        tenant_id=TenantId(row.tenant_id),
        name=row.name,
        key_prefix=row.key_prefix,
        secret_hash=row.secret_hash,
        roles=frozenset(row.roles or ()),
        created_at=row.created_at,
        created_by=row.created_by,
        expires_at=row.expires_at,
        last_used_at=row.last_used_at,
        revoked_at=row.revoked_at,
    )


class PostgresUserRepository(UserRepository):
    def __init__(self, session: Session) -> None:
        self._session = session

    def find_by_email(self, email: str) -> User | None:
        # Normalised here as well as in the entity. The entity cannot
        # help on the read path — there is no entity yet — and a lookup
        # for `Alice@` that misses a row stored as `alice@` is a login
        # that fails for a legitimate user.
        normalized = email.strip().lower()
        row = self._session.execute(
            select(PostgresUserModel).where(PostgresUserModel.email == normalized)
        ).scalar_one_or_none()
        return None if row is None else user_to_domain(row)

    def update_password_hash(self, *, user_id: str, password_hash: str) -> None:
        row = self._session.get(PostgresUserModel, user_id)
        if row is None:  # pragma: no cover - the caller just read this user
            return
        row.password_hash = password_hash


class PostgresApiKeyRepository(ApiKeyRepository):
    def __init__(self, session: Session) -> None:
        self._session = session

    def create(self, api_key: ApiKey) -> None:
        self._session.add(
            PostgresApiKeyModel(
                id=api_key.id,
                tenant_id=str(api_key.tenant_id),
                name=api_key.name,
                key_prefix=api_key.key_prefix,
                secret_hash=api_key.secret_hash,
                roles=sorted(api_key.roles),
                created_by=api_key.created_by,
                created_at=api_key.created_at,
                expires_at=api_key.expires_at,
                last_used_at=api_key.last_used_at,
                revoked_at=api_key.revoked_at,
            )
        )

    def list_for_tenant(self, tenant_id: TenantId) -> tuple[ApiKey, ...]:
        rows = (
            self._session.execute(
                select(PostgresApiKeyModel)
                .where(PostgresApiKeyModel.tenant_id == str(tenant_id))
                # Newest first, with `id` as tiebreaker so two keys
                # created in the same transaction do not swap order
                # between requests.
                .order_by(
                    PostgresApiKeyModel.created_at.desc(),
                    PostgresApiKeyModel.id.desc(),
                )
            )
            .scalars()
            .all()
        )
        return tuple(api_key_to_domain(row) for row in rows)

    def find_by_prefix(self, key_prefix: str) -> ApiKey | None:
        if not key_prefix:
            return None
        row = self._session.execute(
            select(PostgresApiKeyModel).where(PostgresApiKeyModel.key_prefix == key_prefix)
        ).scalar_one_or_none()
        return None if row is None else api_key_to_domain(row)

    def get(self, *, tenant_id: TenantId, key_id: str) -> ApiKey | None:
        row = self._session.execute(
            select(PostgresApiKeyModel).where(
                PostgresApiKeyModel.id == key_id,
                # The tenant predicate is what makes a foreign key id
                # indistinguishable from a nonexistent one.
                PostgresApiKeyModel.tenant_id == str(tenant_id),
            )
        ).scalar_one_or_none()
        return None if row is None else api_key_to_domain(row)

    def save(self, api_key: ApiKey) -> None:
        row = self._session.get(PostgresApiKeyModel, api_key.id)
        if row is None:  # pragma: no cover - defensive
            return
        # Only the mutable lifecycle fields. `secret_hash`, `key_prefix`
        # and `tenant_id` are deliberately not writable through this
        # path: a "save" that could move a key to another tenant or
        # replace its secret is a much larger authority than revoking.
        row.last_used_at = api_key.last_used_at
        row.revoked_at = api_key.revoked_at


__all__ = [
    "PostgresApiKeyRepository",
    "PostgresUserRepository",
    "api_key_to_domain",
    "user_to_domain",
]
