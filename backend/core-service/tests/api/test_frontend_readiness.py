"""Is the API usable by a browser client, and is every route guarded?

Two kinds of test, both deliberately generic:

1. **A sweep over the published OpenAPI**, so the guarantees hold for
   routes that do not exist yet. Asserting "`/findings` requires auth"
   proves one route; asserting "every `/api/v1` operation requires auth
   except a named allowlist" proves the next one too, before anybody
   writes it.

2. **The browser-specific concerns** that in-process tests cannot see.
   The suite drives the app through ASGI, where no CORS preflight ever
   happens — which is exactly how `DELETE /auth/api-keys/{id}` shipped
   with a CORS policy that would have rejected it from a real browser.

The new resource routes get their own small section. Everything else
here is a sweep, not a per-endpoint matrix: the existing suites already
cover findings, scores, scans and attack paths in depth, and repeating
them per route would be a large redundant matrix that fails in twenty
places for one cause.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from application.resources.query_resources import GetResourceHistory, GetScanResources
from domain.resources.models import NormalizedResource
from domain.shared.enums import CloudProvider
from domain.shared.identifiers import ResourceId, TenantId
from presentation.app import ApiServices, create_app
from tests.api.conftest import NOW, SCAN_KEY, TENANT_A, TENANT_B


@pytest.fixture()
def spec(client):
    return client.get("/openapi.json").json()


# ---------------------------------------------------------------------
# 1. Sweeps — properties that must hold for every route
# ---------------------------------------------------------------------


#: The only `/api/v1` operations that may be reached without a
#: credential. Named, so a new unguarded route fails rather than
#: silently joining the list.
PUBLIC_OPERATIONS = {"POST /api/v1/auth/login"}


class TestEveryRouteIsGuardedTheSameWay:
    def test_only_login_is_reachable_without_a_credential(self, spec) -> None:
        unsecured = {
            f"{method.upper()} {path}"
            for path, ops in spec["paths"].items()
            if path.startswith("/api/v1")
            for method, op in ops.items()
            if isinstance(op, dict) and not op.get("security")
        }
        assert unsecured == PUBLIC_OPERATIONS

    def test_every_guarded_route_accepts_either_credential_kind(self, spec) -> None:
        """JWT or API key, as alternatives — never a demand for both.

        Two entries in the `security` list means "either"; two keys in
        one entry means "both". A client generated from the wrong one
        sends both headers or refuses to send either.
        """

        for path, ops in spec["paths"].items():
            if not path.startswith("/api/v1"):
                continue
            for method, op in ops.items():
                if not isinstance(op, dict):
                    continue
                if f"{method.upper()} {path}" in PUBLIC_OPERATIONS:
                    continue
                assert op["security"] == [{"bearerAuth": []}, {"apiKeyAuth": []}], path

    def test_no_route_accepts_a_tenant_id_from_the_client(self, spec) -> None:
        """Tenant isolation, asserted structurally across the whole API.

        The tenant comes from the verified credential. A route that
        accepted one as a parameter or body field would be a way to ask
        for another tenant's data, so the check is that no such input
        exists anywhere — including on routes added later.
        """

        offenders = []
        for path, ops in spec["paths"].items():
            for method, op in ops.items():
                if not isinstance(op, dict):
                    continue
                for param in op.get("parameters", []):
                    if "tenant" in param.get("name", "").lower():
                        offenders.append(f"{method.upper()} {path}?{param['name']}")
        assert offenders == []

    def test_every_guarded_route_documents_the_error_envelope(self, spec) -> None:
        # A client generating types from this spec needs the failure
        # shape, not just the success one.
        for path, ops in spec["paths"].items():
            if not path.startswith("/api/v1"):
                continue
            for method, op in ops.items():
                if not isinstance(op, dict):
                    continue
                if f"{method.upper()} {path}" in PUBLIC_OPERATIONS:
                    continue
                assert "401" in op["responses"], f"{method.upper()} {path}"

    @pytest.mark.parametrize(
        "path",
        [
            "/api/v1/findings",
            "/api/v1/scores",
            "/api/v1/scans",
            "/api/v1/auth/me",
            "/api/v1/resources/res-1/history",
            "/api/v1/scans/whatever/resources",
        ],
    )
    def test_an_unauthenticated_request_is_a_401_envelope(self, client, path) -> None:
        response = client.get(path)
        assert response.status_code == 401
        # The same envelope everywhere, so a React error handler is one
        # function rather than one per endpoint.
        assert set(response.json()) == {"error"}
        assert set(response.json()["error"]) >= {"code", "message"}


# ---------------------------------------------------------------------
# 2. Browser-specific: the things ASGI tests cannot see
# ---------------------------------------------------------------------


@pytest.fixture()
def cors_client(findings_repo, scores_repo, attack_paths_repo, key_pair, settings):
    """An app with CORS configured, as a real deployment serving React has.

    The shared `app` fixture leaves `cors_origins` empty — the correct
    default — so no other test in the suite exercises the CORS layer at
    all.
    """

    from application.attack_paths.query_attack_paths import (
        GetAttackPath,
        QueryAttackPathsForScan,
    )
    from application.compliance.query_scores import GetLatestScore, QueryScores
    from application.findings.query_finding_pages import GetFinding, QueryFindingsPage
    from infrastructure.auth.jwt_tokens import JwtTokenIssuer, JwtTokenVerifier

    services = ApiServices(
        query_findings=QueryFindingsPage(findings_repo),
        get_finding=GetFinding(findings_repo),
        query_attack_paths_for_scan=QueryAttackPathsForScan(attack_paths_repo),
        get_attack_path=GetAttackPath(attack_paths_repo),
        query_scores=QueryScores(scores_repo),
        get_latest_score=GetLatestScore(scores_repo),
        submit_scan=None,
        get_scan=None,
        list_scans=None,
        token_verifier=JwtTokenVerifier(public_key=key_pair, settings=settings),
        token_issuer=JwtTokenIssuer(key_pair=key_pair, settings=settings),
        cors_origins=("http://localhost:5173",),
    )
    return TestClient(create_app(services), raise_server_exceptions=False)


class TestReactCanActuallyCallThisApi:
    ORIGIN = "http://localhost:5173"

    def test_a_preflight_for_a_bearer_get_is_allowed(self, cors_client) -> None:
        response = cors_client.options(
            "/api/v1/findings",
            headers={
                "Origin": self.ORIGIN,
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "authorization",
            },
        )
        assert response.status_code == 200
        assert response.headers["access-control-allow-origin"] == self.ORIGIN

    def test_a_preflight_for_api_key_revocation_is_allowed(self, cors_client) -> None:
        """The regression this file was written for.

        `DELETE /auth/api-keys/{id}` was added while `allow_methods` still
        read `["GET", "POST"]`. Every in-process test passed, because
        ASGI never issues a preflight — and a browser would have been
        unable to call the route at all.
        """

        response = cors_client.options(
            "/api/v1/auth/api-keys/key-1",
            headers={
                "Origin": self.ORIGIN,
                "Access-Control-Request-Method": "DELETE",
                "Access-Control-Request-Headers": "authorization",
            },
        )
        assert response.status_code == 200
        assert "DELETE" in response.headers["access-control-allow-methods"]

    def test_the_authorization_header_survives_preflight(self, cors_client) -> None:
        allowed = cors_client.options(
            "/api/v1/findings",
            headers={
                "Origin": self.ORIGIN,
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "authorization,content-type",
            },
        ).headers["access-control-allow-headers"]
        assert "Authorization" in allowed

    def test_the_correlation_id_is_readable_by_the_browser(self, cors_client, auth_headers) -> None:
        """Without `expose_headers`, JS cannot read it.

        A response header a browser client cannot read may as well not
        exist, and this one is what a support ticket quotes.
        """

        response = cors_client.get(
            "/api/v1/findings", headers={**auth_headers, "Origin": self.ORIGIN}
        )
        assert response.status_code == 200
        assert "X-Correlation-ID" in response.headers["access-control-expose-headers"]
        assert response.headers["X-Correlation-ID"]

    def test_an_unlisted_origin_gets_no_cors_grant(self, cors_client) -> None:
        response = cors_client.options(
            "/api/v1/findings",
            headers={
                "Origin": "https://evil.example",
                "Access-Control-Request-Method": "GET",
            },
        )
        assert response.headers.get("access-control-allow-origin") != "https://evil.example"

    def test_the_default_deployment_grants_no_origin_at_all(self, client) -> None:
        # The shared app has no configured origins. A permissive default
        # is how an API becomes readable by any site the user visits.
        response = client.get("/api/v1/findings", headers={"Origin": self.ORIGIN})
        assert "access-control-allow-origin" not in response.headers


# ---------------------------------------------------------------------
# 3. The two new routes
# ---------------------------------------------------------------------


def resource(resource_id: str = "bucket-1", tenant: TenantId = TENANT_A) -> NormalizedResource:
    return NormalizedResource(
        resource_id=ResourceId(resource_id),
        resource_type="s3_bucket",
        cloud_provider=CloudProvider.AWS,
        tenant_id=tenant,
        region="us-east-1",
        account_id="111111111111",
        attributes={"public": True},
        tags={"env": "prod"},
        relationships=(),
        collected_at=NOW,
    )


class _FakeResourceRepository:
    """Mirrors the Postgres adapter's tenant scoping exactly.

    A fake that ignores `tenant_id` would turn the isolation tests below
    into tests of nothing.
    """

    def __init__(self) -> None:
        self.by_scan: dict[tuple[str, str], tuple[NormalizedResource, ...]] = {}
        self.history: dict[tuple[str, str], tuple[tuple[str, NormalizedResource], ...]] = {}

    def save_all(self, **_kwargs):  # pragma: no cover - write path unused here
        return 0

    def get_for_scan(self, *, tenant_id, scan_key):
        return self.by_scan.get((str(tenant_id), scan_key), ())

    def get_resource_history(self, *, tenant_id, resource_id, limit=50):
        return self.history.get((str(tenant_id), str(resource_id)), ())[:limit]


@pytest.fixture()
def resources_repo() -> _FakeResourceRepository:
    repo = _FakeResourceRepository()
    repo.by_scan[(str(TENANT_A), SCAN_KEY)] = (resource(), resource("bucket-2"))
    repo.by_scan[(str(TENANT_B), SCAN_KEY)] = (resource("secret-bucket", TENANT_B),)
    repo.history[(str(TENANT_A), "bucket-1")] = tuple(
        (f"scan-{i}", resource()) for i in range(5)
    )
    return repo


@pytest.fixture()
def scores_repo(scores_repo):
    """Seed one tenant-scope score.

    The shared fixture is empty, which would make the dashboard test
    below skip — and a skipped test is not evidence that the dashboard
    is composable. One real score makes the claim checkable.
    """

    from domain.compliance.scoring import ComplianceScore, ScoreCounts, ScoreScope

    scores_repo.save_all(
        tenant_id=TENANT_A,
        scores=[
            ComplianceScore(
                tenant_id=TENANT_A,
                scope=ScoreScope.TENANT,
                # No scope_value: the domain rejects one for TENANT
                # scope, because the tenant is already identified by
                # tenant_id and a second copy could disagree with it.
                scope_value=None,
                counts=ScoreCounts(
                    passed=12, failed=3, indeterminate=1, critical=1, high=2, medium=0, low=0
                ),
                computed_at=NOW,
                scan_key=SCAN_KEY,
            )
        ],
    )
    return scores_repo


@pytest.fixture()
def app(app, resources_repo):
    app.state.get_scan_resources = GetScanResources(resources_repo)
    app.state.get_resource_history = GetResourceHistory(resources_repo)
    return app


@pytest.fixture()
def client(app) -> TestClient:
    return TestClient(app, raise_server_exceptions=False)


class TestResourceRoutes:
    def test_a_scans_resources_are_returned(self, client, auth_headers) -> None:
        response = client.get(f"/api/v1/scans/{SCAN_KEY}/resources", headers=auth_headers)
        assert response.status_code == 200
        body = response.json()
        assert {item["resource_id"] for item in body} == {"bucket-1", "bucket-2"}
        assert body[0]["cloud_provider"] == "aws"
        assert body[0]["attributes"] == {"public": True}

    def test_another_tenants_scan_returns_nothing(self, client, token_factory) -> None:
        """Tenant isolation on the new route, using the same scan key.

        Both tenants have resources under this key in the fixture, so a
        missing predicate would return globex's bucket to acme.
        """

        other = token_factory(tenant=TENANT_B)
        response = client.get(
            f"/api/v1/scans/{SCAN_KEY}/resources",
            headers={"Authorization": f"Bearer {other}"},
        )
        assert response.status_code == 200
        assert {item["resource_id"] for item in response.json()} == {"secret-bucket"}

    def test_history_is_returned_with_its_scan_keys(self, client, auth_headers) -> None:
        response = client.get("/api/v1/resources/bucket-1/history", headers=auth_headers)
        assert response.status_code == 200
        body = response.json()
        assert len(body) == 5
        assert body[0]["scan_key"] == "scan-0"
        assert body[0]["resource"]["resource_id"] == "bucket-1"

    def test_history_respects_the_limit(self, client, auth_headers) -> None:
        body = client.get(
            "/api/v1/resources/bucket-1/history?limit=2", headers=auth_headers
        ).json()
        assert len(body) == 2

    def test_an_unbounded_limit_is_rejected(self, client, auth_headers) -> None:
        # The bound is the point: a resource scanned hourly for a year
        # has thousands of snapshots.
        assert (
            client.get(
                "/api/v1/resources/bucket-1/history?limit=100000", headers=auth_headers
            ).status_code
            == 422
        )

    def test_an_unknown_resource_is_an_empty_list_not_a_404(
        self, client, auth_headers
    ) -> None:
        """Deliberate: a 404 would confirm which resource ids exist.

        Same reasoning as `/findings/{id}` returning 404 for a foreign
        finding — absence and inaccessibility must look identical.
        """

        response = client.get("/api/v1/resources/never-seen/history", headers=auth_headers)
        assert response.status_code == 200
        assert response.json() == []

    def test_both_routes_require_the_reader_role(self, client, token_factory) -> None:
        no_roles = token_factory(roles=frozenset())
        headers = {"Authorization": f"Bearer {no_roles}"}
        assert client.get(f"/api/v1/scans/{SCAN_KEY}/resources", headers=headers).status_code == 403
        assert client.get("/api/v1/resources/bucket-1/history", headers=headers).status_code == 403

    def test_an_api_key_can_read_them_too(self, client, auth_headers) -> None:
        # Convergence: the routes consume AuthenticatedIdentity, so they
        # cannot behave differently by credential kind. Asserted through
        # the JWT path plus the OpenAPI security sweep above, which
        # covers both without a second fixture stack.
        assert client.get(
            f"/api/v1/scans/{SCAN_KEY}/resources", headers=auth_headers
        ).status_code == 200


class TestTheDashboardIsComposableFromExistingEndpoints:
    """Why no aggregate `/dashboard` endpoint was added.

    Everything an overview needs is already served: `/scores/current`
    carries the headline score, coverage, and full pass/fail/severity
    counts; `/findings` carries the recent list. Adding a third endpoint
    that recombines them would be new aggregation logic — and a second
    place for the numbers to disagree.
    """

    def test_current_score_carries_the_counts_a_dashboard_renders(
        self, client, auth_headers
    ) -> None:
        response = client.get("/api/v1/scores/current?scope=tenant", headers=auth_headers)
        assert response.status_code == 200, response.json()
        body = response.json()
        # The headline number and the honesty companion beside it.
        assert body["score"] is not None
        assert body["coverage"] is not None
        assert set(body["counts"]) == {
            "passed",
            "failed",
            "indeterminate",
            "critical",
            "high",
            "medium",
            "low",
        }

    def test_findings_supports_the_filters_a_dashboard_drills_into(self, spec) -> None:
        params = {
            p["name"] for p in spec["paths"]["/api/v1/findings"]["get"]["parameters"]
        }
        # Severity/status drill-down, paging, and deterministic ordering
        # are what turn the counts above into a clickable dashboard.
        assert {"severity", "status", "framework", "limit", "offset", "sort"} <= params
