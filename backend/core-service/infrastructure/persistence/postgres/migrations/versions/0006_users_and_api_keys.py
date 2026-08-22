"""Users and API keys (authentication completion).

Revision ID: 0006
Revises: 0005

Adds two tables and touches nothing else. No existing table, column,
constraint, index or row is modified — the authentication work is
entirely additive, so a deployment that has not rolled out the new
endpoints is unaffected by running this.

**`users.email` is globally unique, not unique per tenant.** Login has
no tenant input: the tenant is what authentication *produces*, never
what it consumes. A per-tenant constraint would let two accounts claim
one address and make `find_by_email` ambiguous at exactly the moment
ambiguity is unacceptable.

**`api_keys.key_prefix` is unique and indexed** because it is the lookup
path on every authenticated machine request. Verification is: parse the
prefix, fetch one row, compare hashes in constant time. Hashing the
presented secret and scanning instead would be a table scan per request
and a timing oracle.

**Nothing here can hold a usable credential.** `password_hash` is
Argon2id; `secret_hash` is SHA-256 of a 256-bit random key (correct for
that input — see infrastructure/auth/hashing.py for why the two differ);
`key_prefix` is the deliberately public half.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

_JSONB = postgresql.JSONB(astext_type=sa.Text())


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.String(length=128), nullable=False),
        sa.Column("tenant_id", sa.String(length=255), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("roles", _JSONB, nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_users"),
        sa.UniqueConstraint("email", name="uq_users_email"),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)
    op.create_index("ix_users_tenant", "users", ["tenant_id"], unique=False)

    op.create_table(
        "api_keys",
        sa.Column("id", sa.String(length=128), nullable=False),
        sa.Column("tenant_id", sa.String(length=255), nullable=False),
        sa.Column("name", sa.String(length=128), nullable=False),
        sa.Column("key_prefix", sa.String(length=64), nullable=False),
        sa.Column("secret_hash", sa.String(length=128), nullable=False),
        sa.Column("roles", _JSONB, nullable=False),
        sa.Column("created_by", sa.String(length=255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_api_keys"),
        sa.UniqueConstraint("key_prefix", name="uq_api_keys_prefix"),
    )
    op.create_index("ix_api_keys_prefix", "api_keys", ["key_prefix"], unique=True)
    op.create_index(
        "ix_api_keys_tenant_created", "api_keys", ["tenant_id", "created_at"], unique=False
    )


def downgrade() -> None:
    # Dropping `api_keys` destroys every machine credential, and
    # dropping `users` every human account. Both are irreversible: the
    # secrets cannot be reconstructed from anything that remains, so a
    # downgrade-then-upgrade cycle means re-provisioning by hand.
    # Written out anyway because a migration without a downgrade cannot
    # be tested end to end, and untested migrations are how a rollback
    # fails at the worst moment.
    op.drop_index("ix_api_keys_tenant_created", table_name="api_keys")
    op.drop_index("ix_api_keys_prefix", table_name="api_keys")
    op.drop_table("api_keys")

    op.drop_index("ix_users_tenant", table_name="users")
    op.drop_index("ix_users_email", table_name="users")
    op.drop_table("users")
