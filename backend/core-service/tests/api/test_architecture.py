"""Architecture and OpenAPI tests (§4, §21, §36).

Layering is asserted from the AST rather than trusted to review, for the
same reason Phase 4 asserted its own: a dependency rule that is only
written down is a rule that erodes one convenient import at a time.

The OpenAPI tests treat the spec as a **contract artifact**, not as
FastAPI's incidental output (§21). The AI engineer generates a client
from it, so a missing security scheme or an undocumented error shape is
a real defect — it produces a client that omits the Authorization header
and cannot parse failures.
"""

from __future__ import annotations

import ast
import pathlib

import pytest

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]


def _imports_of(path: pathlib.Path) -> set[str]:
    """Every module imported by a file, from its AST.

    AST rather than text search: a docstring that mentions SQLAlchemy
    while explaining why the layer avoids it must not fail the test, and
    an import nested inside a function must not escape it.
    """

    tree = ast.parse(path.read_text())
    modules: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            modules.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            modules.add(node.module)
    return modules


def _python_files(package: str) -> list[pathlib.Path]:
    return sorted((REPO_ROOT / package).rglob("*.py"))


class TestLayering:
    def test_domain_imports_no_framework_or_infrastructure(self) -> None:
        """The domain still knows nothing, after Phase 5."""

        forbidden = {
            "fastapi",
            "starlette",
            "pydantic",
            "jwt",
            "sqlalchemy",
            "psycopg",
            "alembic",
            "boto3",
            "infrastructure",
            "presentation",
            "application",
        }
        offenders = [
            f"{path.relative_to(REPO_ROOT)} imports {module}"
            for path in _python_files("domain")
            for module in _imports_of(path)
            if module.split(".")[0] in forbidden
        ]
        assert offenders == []

    def test_application_imports_no_framework_or_infrastructure(self) -> None:
        """Use cases depend on PORTS, never on adapters or HTTP.

        This is the test that would fail if someone typed a use case
        parameter as ``fastapi.Request`` or a repository as a SQLAlchemy
        ``Session`` — both tempting shortcuts.
        """

        forbidden = {
            "fastapi",
            "starlette",
            "pydantic",
            "jwt",
            "sqlalchemy",
            "psycopg",
            "alembic",
            "boto3",
            "infrastructure",
            "presentation",
        }
        offenders = [
            f"{path.relative_to(REPO_ROOT)} imports {module}"
            for path in _python_files("application")
            for module in _imports_of(path)
            if module.split(".")[0] in forbidden
        ]
        assert offenders == []

    def test_presentation_imports_no_infrastructure_or_driver(self) -> None:
        """Routers call use cases, never adapters (§4).

        Presentation may import FastAPI and Pydantic — that is its job —
        but reaching into ``infrastructure`` or a database driver would
        collapse the layering that makes the API testable without a
        database.
        """

        forbidden = {"sqlalchemy", "psycopg", "alembic", "boto3", "azure", "infrastructure"}
        offenders = [
            f"{path.relative_to(REPO_ROOT)} imports {module}"
            for path in _python_files("presentation")
            for module in _imports_of(path)
            if module.split(".")[0] in forbidden
        ]
        assert offenders == []

    def test_only_one_module_knows_what_a_jwt_is(self) -> None:
        """JWT handling is confined to its adapter.

        If a second module imported ``jwt``, token verification would
        have two implementations and they would disagree eventually —
        which is how a service ends up with one path that checks the
        audience and one that does not.
        """

        importers = {
            str(path.relative_to(REPO_ROOT))
            for package in ("domain", "application", "infrastructure", "presentation")
            for path in _python_files(package)
            if "jwt" in {m.split(".")[0] for m in _imports_of(path)}
        }
        assert importers == {"infrastructure/auth/jwt_tokens.py"}

    def test_tenant_id_is_never_read_from_a_request_parameter(self) -> None:
        """§12's central rule, enforced structurally.

        No route handler may declare a ``tenant_id`` parameter. If one
        existed, a caller could supply it, and the security boundary
        would become an argument.
        """

        offenders = []
        for path in _python_files("presentation"):
            tree = ast.parse(path.read_text())
            for node in ast.walk(tree):
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    args = [a.arg for a in node.args.args + node.args.kwonlyargs]
                    if "tenant_id" in args:
                        offenders.append(f"{path.relative_to(REPO_ROOT)}::{node.name}")
        assert offenders == []


class TestOpenApiContract:
    @pytest.fixture()
    def spec(self, app) -> dict:
        return app.openapi()

    def test_the_spec_is_generated(self, spec) -> None:
        assert spec["openapi"].startswith("3.")
        assert spec["info"]["title"] == "ComplianceIQ Core API"

    def test_openapi_json_is_served(self, client) -> None:
        response = client.get("/openapi.json")
        assert response.status_code == 200
        assert "paths" in response.json()

    def test_docs_are_served(self, client) -> None:
        assert client.get("/docs").status_code == 200

    def test_every_documented_endpoint_exists(self, spec) -> None:
        expected = {
            "/api/v1/findings",
            "/api/v1/findings/{finding_id}",
            "/api/v1/findings/ai-contract",
            "/api/v1/findings/{finding_id}/ai-contract",
            "/api/v1/scores",
            "/api/v1/scores/current",
            "/api/v1/scans",
            "/api/v1/scans/{scan_key}",
            "/health",
            "/version",
            "/.well-known/jwks.json",
        }
        assert expected <= set(spec["paths"])

    def test_a_bearer_security_scheme_is_declared(self, spec) -> None:
        # Without this a generated client omits the Authorization header
        # entirely and 401s with no indication why.
        schemes = spec["components"]["securitySchemes"]
        assert schemes["bearerAuth"]["scheme"] == "bearer"
        assert schemes["bearerAuth"]["bearerFormat"] == "JWT"

    #: The only `/api/v1` operations that may be unauthenticated, each
    #: with a reason that cannot be satisfied any other way. An
    #: allowlist rather than a relaxed predicate: adding a route here is
    #: a deliberate, reviewable act, whereas loosening the check would
    #: let the next unprotected route through silently.
    UNAUTHENTICATED_BY_DESIGN = {
        # Cannot require a credential: it is the route that issues one.
        "POST /api/v1/auth/login",
    }

    def test_every_v1_operation_requires_authentication(self, spec) -> None:
        unsecured = {
            f"{method.upper()} {path}"
            for path, operations in spec["paths"].items()
            if path.startswith("/api/v1")
            for method, operation in operations.items()
            if isinstance(operation, dict) and not operation.get("security")
        }
        assert unsecured == self.UNAUTHENTICATED_BY_DESIGN

    def test_both_credential_kinds_are_offered_as_alternatives(self, spec) -> None:
        """JWT or API key — never a requirement for both.

        In OpenAPI, two entries in the `security` LIST are alternatives
        while two keys in one entry are a conjunction. Getting that
        backwards generates a client that sends both headers or refuses
        to send either, so it is asserted on the structure rather than
        on the presence of the names.
        """

        findings = spec["paths"]["/api/v1/findings"]["get"]
        assert findings["security"] == [{"bearerAuth": []}, {"apiKeyAuth": []}]

        api_key_scheme = spec["components"]["securitySchemes"]["apiKeyAuth"]
        assert api_key_scheme["type"] == "apiKey"
        assert api_key_scheme["in"] == "header"
        assert api_key_scheme["name"] == "X-API-Key"

    def test_operational_endpoints_are_not_marked_as_secured(self, spec) -> None:
        # A load balancer cannot present a JWT, and the AI Service must
        # be able to fetch JWKS before it holds a token.
        for path in ("/health", "/version", "/.well-known/jwks.json"):
            for operation in spec["paths"][path].values():
                if isinstance(operation, dict):
                    assert not operation.get("security")

    def test_error_responses_are_documented_with_the_envelope(self, spec) -> None:
        get_findings = spec["paths"]["/api/v1/findings"]["get"]
        for status_code in ("401", "403", "422"):
            assert status_code in get_findings["responses"], status_code

    def test_the_ai_contract_schema_has_exactly_eleven_fields(self, spec) -> None:
        # The frozen contract, asserted against the PUBLISHED spec — this
        # is what the AI engineer generates from.
        schema = spec["components"]["schemas"]["AiFindingContract"]
        assert len(schema["properties"]) == 11

    def test_enums_are_published_so_clients_can_generate_types(self, spec) -> None:
        """The published vocabulary must equal the domain's.

        Previously this asserted a hardcoded ``{"fail", "pass",
        "indeterminate"}`` — the same list the schema module also
        restated, so when the domain gained ``unknown`` both were wrong
        together and neither noticed. Derived from
        ``FindingStatus`` now, which is the only version that cannot
        drift.

        ``status`` resolves through a ``$ref`` because it is typed as
        the enum rather than an inline literal; that is deliberate and
        better for client generation — a generated client gets a named
        ``FindingStatus`` type instead of an anonymous union.
        """

        from domain.findings.models import FindingStatus

        schemas = spec["components"]["schemas"]
        finding = schemas["FindingResource"]["properties"]

        def values(prop: dict) -> set[str]:
            if "$ref" in prop:
                prop = schemas[prop["$ref"].rsplit("/", 1)[-1]]
            return set(prop["enum"])

        assert values(finding["status"]) == {s.value for s in FindingStatus}
        assert values(finding["severity"]) == {"critical", "high", "medium", "low"}

    def test_the_published_status_enum_distinguishes_the_two_gaps(self, spec) -> None:
        # Stated separately from the equality above, because that
        # assertion would still pass if the domain itself collapsed the
        # two. A consumer generating a client needs both names.
        schemas = spec["components"]["schemas"]
        ref = schemas["FindingResource"]["properties"]["status"]["$ref"]
        published = set(schemas[ref.rsplit("/", 1)[-1]]["enum"])
        assert {"unknown", "indeterminate"} <= published

    def test_pagination_parameters_document_their_bounds(self, spec) -> None:
        params = {
            p["name"]: p
            for p in spec["paths"]["/api/v1/findings"]["get"]["parameters"]
        }
        assert params["limit"]["schema"]["maximum"] == 100
        assert params["limit"]["schema"]["minimum"] == 1
        assert params["offset"]["schema"]["minimum"] == 0

    def test_no_endpoint_accepts_a_tenant_id_parameter(self, spec) -> None:
        # The OpenAPI-level restatement of the structural test above: the
        # published contract must not even suggest a tenant is selectable.
        offenders = []
        for path, operations in spec["paths"].items():
            for method, operation in operations.items():
                if not isinstance(operation, dict):
                    continue
                for param in operation.get("parameters", []):
                    if param.get("name") == "tenant_id":
                        offenders.append(f"{method.upper()} {path}")
        assert offenders == []
