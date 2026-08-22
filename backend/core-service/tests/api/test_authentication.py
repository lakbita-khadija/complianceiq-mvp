"""Login, `/auth/me`, API keys — the behaviour this step added.

Deliberately not exhaustive. Issuer/audience validation, token forgery,
role separation, IDOR and the error envelope are already covered by
`test_security.py` and `test_contracts.py` against the *same*
dependencies these routes use, so re-asserting them here would test the
test suite rather than the code.

What is new, and therefore what is here:

* a password can be exchanged for the existing token;
* the 401 for a bad login is indistinguishable from the 401 for an
  unknown address;
* an API key secret is returned exactly once and is never stored or
  listed;
* a key authenticates real routes, and revocation/expiry stop it;
* both credential kinds land on the same identity, with the same tenant
  scoping and the same RBAC.
"""

from __future__ import annotations

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from application.identity.api_keys import (
    ApiKeyAuthenticator,
    CreateApiKey,
    ListApiKeys,
    RevokeApiKey,
)
from application.identity.authenticate import AuthenticateUser
from application.ports.auth import Role, TokenRequest
from domain.identity.models import User
from infrastructure.auth.hashing import Argon2PasswordHasher, Sha256ApiKeyHasher
from infrastructure.persistence.memory.repositories import (
    InMemoryApiKeyRepository,
    InMemoryUserRepository,
)
from infrastructure.system.adapters import FrozenClock, SequentialIdGenerator
from tests.api.conftest import NOW, TENANT_A, TENANT_B

PASSWORD = "correct horse battery staple"

#: One hasher for the module. Argon2 is ~100ms per call by design, and
#: constructing one per test would make this file take minutes.
_HASHER = Argon2PasswordHasher()
_PASSWORD_HASH = _HASHER.hash(PASSWORD)


@pytest.fixture()
def users() -> InMemoryUserRepository:
    repo = InMemoryUserRepository()
    repo.add(
        User(
            id="user-a",
            tenant_id=TENANT_A,
            email="admin@acme.test",
            password_hash=_PASSWORD_HASH,
            roles=frozenset({"reader", "admin"}),
            created_at=NOW,
        ),
        User(
            id="user-b",
            tenant_id=TENANT_B,
            email="admin@globex.test",
            password_hash=_PASSWORD_HASH,
            roles=frozenset({"reader", "admin"}),
            created_at=NOW,
        ),
        User(
            id="user-disabled",
            tenant_id=TENANT_A,
            email="disabled@acme.test",
            password_hash=_PASSWORD_HASH,
            roles=frozenset({"reader"}),
            created_at=NOW,
            is_active=False,
        ),
    )
    return repo


@pytest.fixture()
def api_keys() -> InMemoryApiKeyRepository:
    return InMemoryApiKeyRepository()


@pytest.fixture()
def audit_recorder(audit):
    return audit


@pytest.fixture()
def app(app, users, api_keys, issuer, audit_recorder):
    """Extend the shared app with the authentication use cases.

    Built on the existing `app` fixture rather than a parallel one, so
    these routes are exercised inside the same application — same
    middleware, same error handlers, same `current_identity` — as every
    other API test.
    """

    clock = FrozenClock(NOW)
    key_hasher = Sha256ApiKeyHasher()

    app.state.authenticate_user = AuthenticateUser(
        users=users,
        passwords=_HASHER,
        token_issuer=issuer,
        clock=clock,
        audit=audit_recorder,
    )
    app.state.create_api_key = CreateApiKey(
        keys=api_keys,
        hasher=key_hasher,
        clock=clock,
        ids=SequentialIdGenerator(prefix="key"),
        audit=audit_recorder,
    )
    app.state.list_api_keys = ListApiKeys(keys=api_keys)
    app.state.revoke_api_key = RevokeApiKey(keys=api_keys, clock=clock, audit=audit_recorder)
    app.state.api_key_verifier = ApiKeyAuthenticator(
        keys=api_keys, hasher=key_hasher, clock=clock, audit=audit_recorder
    )
    return app


@pytest.fixture()
def client(app) -> TestClient:
    return TestClient(app, raise_server_exceptions=False)


def login(client, email: str = "admin@acme.test", password: str = PASSWORD):
    return client.post("/api/v1/auth/login", json={"email": email, "password": password})


# ---------------------------------------------------------------------
# Login
# ---------------------------------------------------------------------


class TestLogin:
    def test_valid_credentials_return_a_usable_token(self, client) -> None:
        response = login(client)
        assert response.status_code == 200
        body = response.json()
        assert body["token_type"] == "Bearer"
        assert body["tenant_id"] == str(TENANT_A)
        assert body["roles"] == ["admin", "reader"]

        # The point of the endpoint: the token works on a real route.
        headers = {"Authorization": f"Bearer {body['access_token']}"}
        assert client.get("/api/v1/findings", headers=headers).status_code == 200

    def test_wrong_password_is_401(self, client) -> None:
        response = login(client, password="wrong")
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "authentication_error"

    def test_an_unknown_address_is_indistinguishable_from_a_wrong_password(
        self, client
    ) -> None:
        """The anti-enumeration property, asserted on the actual bytes.

        Not "both are 401" — both must be the *same* 401. A different
        message, code or field ordering would let an attacker sort
        addresses into "registered" and "not" without ever guessing a
        password.
        """

        unknown = login(client, email="nobody@acme.test")
        wrong = login(client, password="wrong")

        assert unknown.status_code == wrong.status_code == 401
        assert unknown.json()["error"]["code"] == wrong.json()["error"]["code"]
        assert unknown.json()["error"]["message"] == wrong.json()["error"]["message"]

    def test_a_deactivated_account_is_also_indistinguishable(self, client) -> None:
        disabled = login(client, email="disabled@acme.test")
        wrong = login(client, password="wrong")
        assert disabled.status_code == 401
        assert disabled.json()["error"]["message"] == wrong.json()["error"]["message"]

    def test_the_email_is_case_insensitive(self, client) -> None:
        assert login(client, email="ADMIN@ACME.TEST").status_code == 200

    def test_the_response_never_contains_the_password_or_a_hash(self, client) -> None:
        raw = login(client).text
        assert PASSWORD not in raw
        assert "argon2" not in raw
        assert "password" not in raw.lower()


# ---------------------------------------------------------------------
# /auth/me
# ---------------------------------------------------------------------


class TestAuthMe:
    def test_it_reports_the_jwt_identity(self, client, auth_headers) -> None:
        body = client.get("/api/v1/auth/me", headers=auth_headers).json()
        assert body["tenant_id"] == str(TENANT_A)
        assert body["auth_method"] == "jwt"

    def test_it_requires_a_credential(self, client) -> None:
        assert client.get("/api/v1/auth/me").status_code == 401


# ---------------------------------------------------------------------
# API keys
# ---------------------------------------------------------------------


def admin_headers(issuer) -> dict[str, str]:
    token = issuer.issue(
        TokenRequest(
            subject="user-a",
            tenant_id=TENANT_A,
            roles=frozenset({Role.READER, Role.ADMIN}),
        )
    )
    return {"Authorization": f"Bearer {token.access_token}"}


def create_key(client, issuer, **body) -> dict:
    payload = {"name": "CI/CD Scanner", **body}
    response = client.post(
        "/api/v1/auth/api-keys", headers=admin_headers(issuer), json=payload
    )
    assert response.status_code == 201, response.json()
    return response.json()


class TestApiKeyCreation:
    def test_creation_returns_the_secret_once(self, client, issuer) -> None:
        created = create_key(client, issuer)
        assert created["key"].startswith("ciq_live_")
        assert created["key_prefix"].startswith("ciq_live_")
        # The prefix is a prefix of the key, not an independent value.
        assert created["key"].startswith(created["key_prefix"])
        assert "not recoverable" in created["warning"]

    def test_the_secret_is_never_stored(self, client, issuer, api_keys) -> None:
        """The assertion that matters most in this file.

        Checked against the repository, not the response: a stored full
        secret would still produce a correct-looking API.
        """

        created = create_key(client, issuer)
        stored = api_keys.find_by_prefix(created["key_prefix"])
        assert stored is not None
        assert created["key"] not in stored.secret_hash
        assert stored.secret_hash != created["key"]
        # It is a SHA-256 digest, and it verifies.
        assert len(stored.secret_hash) == 64
        assert Sha256ApiKeyHasher().verify(
            secret=created["key"], stored_hash=stored.secret_hash
        )

    def test_listing_never_exposes_a_secret(self, client, issuer) -> None:
        created = create_key(client, issuer)
        response = client.get("/api/v1/auth/api-keys", headers=admin_headers(issuer))
        assert response.status_code == 200

        raw = response.text
        assert created["key"] not in raw
        # Structural, not just this key: no field in the schema can hold
        # one, so a future key cannot leak either.
        for item in response.json():
            assert "key" not in item
            assert "secret" not in item
            assert item["key_prefix"].startswith("ciq_live_")

    def test_two_keys_get_different_secrets(self, client, issuer) -> None:
        first = create_key(client, issuer, name="one")
        second = create_key(client, issuer, name="two")
        assert first["key"] != second["key"]
        assert first["key_prefix"] != second["key_prefix"]

    def test_a_key_cannot_be_granted_roles_the_caller_lacks(self, client, issuer) -> None:
        reader_only = issuer.issue(
            TokenRequest(
                subject="user-a", tenant_id=TENANT_A, roles=frozenset({Role.READER, Role.ADMIN})
            )
        )
        response = client.post(
            "/api/v1/auth/api-keys",
            headers={"Authorization": f"Bearer {reader_only.access_token}"},
            json={"name": "escalate", "roles": ["scanner"]},
        )
        assert response.status_code == 403

    def test_creation_requires_admin(self, client, issuer) -> None:
        reader = issuer.issue(
            TokenRequest(subject="u", tenant_id=TENANT_A, roles=frozenset({Role.READER}))
        )
        response = client.post(
            "/api/v1/auth/api-keys",
            headers={"Authorization": f"Bearer {reader.access_token}"},
            json={"name": "nope"},
        )
        assert response.status_code == 403


class TestApiKeyAuthentication:
    def test_a_valid_key_authenticates_a_real_route(self, client, issuer) -> None:
        created = create_key(client, issuer)
        response = client.get("/api/v1/findings", headers={"X-API-Key": created["key"]})
        assert response.status_code == 200

    def test_it_lands_on_the_same_identity_abstraction(self, client, issuer) -> None:
        """Convergence, asserted end to end.

        `/auth/me` reads only `AuthenticatedIdentity`. That it answers at
        all for an API key is the proof that both credential kinds
        produce the same type — and the tenant it reports is the one the
        key was minted into, not one the caller chose.
        """

        created = create_key(client, issuer)
        body = client.get("/api/v1/auth/me", headers={"X-API-Key": created["key"]}).json()
        assert body["auth_method"] == "api_key"
        assert body["tenant_id"] == str(TENANT_A)
        assert body["subject"] == f"api-key:{created['id']}"
        assert body["email"] is None

    def test_an_unknown_key_is_401(self, client) -> None:
        response = client.get(
            "/api/v1/findings", headers={"X-API-Key": "ciq_live_notarealkeyatall"}
        )
        assert response.status_code == 401

    def test_a_malformed_key_is_401_not_500(self, client) -> None:
        assert client.get("/api/v1/findings", headers={"X-API-Key": "garbage"}).status_code == 401

    def test_a_revoked_key_is_rejected(self, client, issuer) -> None:
        created = create_key(client, issuer)
        headers = {"X-API-Key": created["key"]}
        assert client.get("/api/v1/findings", headers=headers).status_code == 200

        revoked = client.delete(
            f"/api/v1/auth/api-keys/{created['id']}", headers=admin_headers(issuer)
        )
        assert revoked.status_code == 200
        assert revoked.json()["revoked"] is True

        assert client.get("/api/v1/findings", headers=headers).status_code == 401

    def test_an_expired_key_is_rejected(self, client, issuer, api_keys) -> None:
        created = create_key(
            client, issuer, expires_at=(NOW + timedelta(hours=1)).isoformat()
        )
        headers = {"X-API-Key": created["key"]}
        # Still valid at NOW (the app's frozen clock).
        assert client.get("/api/v1/findings", headers=headers).status_code == 200

        # Move the key's expiry into the past rather than the clock into
        # the future: the clock is shared with token issuance, and
        # advancing it would expire the JWTs too and test the wrong thing.
        stored = api_keys.find_by_prefix(created["key_prefix"])
        assert stored is not None
        from dataclasses import replace

        api_keys.save(
            replace(
                stored,
                created_at=NOW - timedelta(days=2),
                expires_at=NOW - timedelta(days=1),
            )
        )
        assert client.get("/api/v1/findings", headers=headers).status_code == 401

    def test_a_bearer_token_wins_when_both_headers_are_present(
        self, client, issuer, auth_headers
    ) -> None:
        created = create_key(client, issuer)
        body = client.get(
            "/api/v1/auth/me", headers={**auth_headers, "X-API-Key": created["key"]}
        ).json()
        assert body["auth_method"] == "jwt"


class TestApiKeyTenantIsolation:
    def test_one_tenant_cannot_revoke_anothers_key(self, client, issuer) -> None:
        """The representative cross-tenant test.

        A 404, not a 403: a foreign key id must be byte-identical to a
        nonexistent one, or the response confirms the id exists
        somewhere — the same IDOR defence `/findings/{id}` uses.
        """

        created = create_key(client, issuer)
        other_tenant = issuer.issue(
            TokenRequest(
                subject="user-b", tenant_id=TENANT_B, roles=frozenset({Role.READER, Role.ADMIN})
            )
        )
        response = client.delete(
            f"/api/v1/auth/api-keys/{created['id']}",
            headers={"Authorization": f"Bearer {other_tenant.access_token}"},
        )
        assert response.status_code == 404

    def test_a_key_only_lists_within_its_own_tenant(self, client, issuer) -> None:
        create_key(client, issuer)
        other_tenant = issuer.issue(
            TokenRequest(
                subject="user-b", tenant_id=TENANT_B, roles=frozenset({Role.READER, Role.ADMIN})
            )
        )
        listed = client.get(
            "/api/v1/auth/api-keys",
            headers={"Authorization": f"Bearer {other_tenant.access_token}"},
        )
        assert listed.status_code == 200
        assert listed.json() == []

    def test_an_api_key_cannot_read_another_tenants_findings(
        self, client, issuer, findings_repo
    ) -> None:
        """RBAC and tenant scoping apply to machine callers identically.

        The shared fixture puts a finding with the same resource id and
        rule in both tenants. A key minted into acme must see acme's.
        """

        created = create_key(client, issuer)
        body = client.get("/api/v1/findings", headers={"X-API-Key": created["key"]}).json()
        assert body["items"]
        assert all(item["tenant_id"] == str(TENANT_A) for item in body["items"])


# ---------------------------------------------------------------------
# Audit
# ---------------------------------------------------------------------


class TestAuthenticationEventsReachTheExistingAuditTrail:
    """One representative test, per the brief — not one per event.

    What matters is that these events use the *existing* recorder and
    the *existing* `AuditAction` vocabulary rather than a parallel log,
    and that no credential material rides along. The domain's
    `AuditEvent` already rejects credential-shaped metadata keys, so
    this checks the values too.
    """

    def test_login_and_key_events_are_recorded_without_credentials(
        self, client, issuer, audit_repo
    ) -> None:
        login(client)
        login(client, password="wrong")
        created = create_key(client, issuer)
        client.delete(
            f"/api/v1/auth/api-keys/{created['id']}", headers=admin_headers(issuer)
        )
        client.get("/api/v1/findings", headers={"X-API-Key": "ciq_live_bogusbogus"})

        actions = [event.action.value for event in audit_repo.all_events]
        assert "login_succeeded" in actions
        assert "login_failed" in actions
        assert "api_key_created" in actions
        assert "api_key_revoked" in actions
        assert "api_key_rejected" in actions

        blob = repr([event.metadata for event in audit_repo.all_events])
        assert PASSWORD not in blob
        assert created["key"] not in blob
        # The prefix IS recorded — that is the point, it is the safe
        # identifier that makes a rejected key traceable.
        assert created["key_prefix"] in blob
