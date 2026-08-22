"""A runnable Core Service for cross-service integration verification.

Why this exists
---------------
`composition.build_production_app()` needs PostgreSQL, and
`composition.build_stub_app()` generates a throwaway signing key at boot
— so neither can demonstrate the one property the integration depends
on: that the Core signs tokens with `JWT_PRIVATE_KEY` and the AI Service
verifies them with the matching `CIQ_JWT_PUBLIC_KEY`.

This harness closes that gap without a database. It composes the REAL,
UNMODIFIED Core classes — the real routers, the real serializers, the
real JWT issuer and verifier, the real tenant scoping and error envelope
— over in-memory repositories, and loads the signing key from the
environment exactly as production does. It is the same pattern
`backend/core-service/scripts/dev_scan_aws.py` uses: wire the production
components from outside every architectural layer.

Development and verification only. It seeds a demo tenant and never
touches a database.

Usage (from the repository root, with `.env` loaded):

    python -m uvicorn tests.integration.core_harness:app --port 8000

Environment:
    JWT_PRIVATE_KEY   required — the same key the AI Service's
                      CIQ_JWT_PUBLIC_KEY was derived from
    JWT_ISSUER        default complianceiq-core
    JWT_AUDIENCE      default complianceiq
    CORS_ORIGINS      comma-separated browser origins
    DEMO_EMAIL        default admin@acme.example
    DEMO_PASSWORD     default Correct-Horse-Battery-Staple-9
    DEMO_TENANT       default acme
"""

from __future__ import annotations

import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

CORE = Path(__file__).resolve().parents[2] / "backend" / "core-service"
sys.path.insert(0, str(CORE))

import composition  # noqa: E402
from application.compliance.query_scores import GetLatestScore, QueryScores  # noqa: E402
from application.findings.query_finding_pages import GetFinding, QueryFindingsPage  # noqa: E402
from application.identity.authenticate import AuthenticateUser  # noqa: E402
from domain.compliance.scoring import ComplianceScore, ScoreCounts, ScoreScope  # noqa: E402
from domain.findings.models import Evidence, Finding, FindingStatus  # noqa: E402
from domain.identity.models import User  # noqa: E402
from domain.scans.models import Scan, ScanCounts, ScanError, ScanStatus, ScanTarget  # noqa: E402
from domain.shared.enums import CloudProvider, Severity  # noqa: E402
from domain.shared.identifiers import FindingId, ResourceId, RuleId, TenantId  # noqa: E402
from infrastructure.auth.hashing import Argon2PasswordHasher  # noqa: E402
from infrastructure.auth.jwt_tokens import JwtTokenIssuer, JwtTokenVerifier  # noqa: E402
from infrastructure.persistence.memory.repositories import (  # noqa: E402
    InMemoryComplianceScoreRepository,
    InMemoryFindingQueryRepository,
    InMemoryUserRepository,
)
from infrastructure.system.adapters import SystemClock  # noqa: E402

DEMO_EMAIL = os.environ.get("DEMO_EMAIL", "admin@acme.example")
DEMO_PASSWORD = os.environ.get("DEMO_PASSWORD", "Correct-Horse-Battery-Staple-9")
DEMO_TENANT = os.environ.get("DEMO_TENANT", "acme")

_NOW = datetime.now(timezone.utc)
_TENANT = TenantId(DEMO_TENANT)

app = composition.build_stub_app(seed=False)

# --------------------------------------------------------------------- #
# Re-key the app with the environment's signing key.
#
# `build_stub_app` generates a fresh key pair each boot, which is right
# for a standalone stub and wrong here: the AI Service holds the public
# half of a specific key, so the Core must sign with its private half or
# every cross-service call is a 401. Both the issuer and the verifier are
# replaced together so the Core still accepts its own tokens.
# --------------------------------------------------------------------- #
_settings = composition._jwt_settings()
_key_pair = composition._load_signing_key()
app.state.token_issuer = JwtTokenIssuer(key_pair=_key_pair, settings=_settings)
app.state.token_verifier = JwtTokenVerifier(public_key=_key_pair, settings=_settings)

# --------------------------------------------------------------------- #
# CORS. `build_stub_app` wires none (ApiServices.cors_origins defaults to
# empty and create_app only adds the middleware when it is non-empty), so
# without this a browser blocks every request at the preflight. This
# mirrors exactly what an operator sets via CORS_ORIGINS in production.
# --------------------------------------------------------------------- #
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402

_origins = [o.strip() for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()]
if _origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type", "X-Correlation-ID"],
    )

# --------------------------------------------------------------------- #
# Authentication. `build_stub_app` wires no /auth routes; this adds the
# real AuthenticateUser use case over a seeded in-memory user, using the
# same token issuer every other route already verifies against.
# --------------------------------------------------------------------- #
_passwords = Argon2PasswordHasher()
_users = InMemoryUserRepository()
_users.add(
    User(
        id="user-1",
        tenant_id=_TENANT,
        email=DEMO_EMAIL,
        password_hash=_passwords.hash(DEMO_PASSWORD),
        roles=frozenset({"reader", "scanner", "admin"}),
        created_at=_NOW,
    )
)
app.state.authenticate_user = AuthenticateUser(
    users=_users,
    passwords=_passwords,
    token_issuer=app.state.token_issuer,
    clock=SystemClock(),
    audit=app.state.audit,
    token_lifetime_seconds=int(os.environ.get("TOKEN_LIFETIME_SECONDS", "3600")),
)

# --------------------------------------------------------------------- #
# Demo data.
#
# Deliberately spans every branch the frontend has to handle: all four
# finding statuses (so the AI contract's pass/fail projection genuinely
# omits some and 409s on others), several control ids and frameworks, and
# every scan status including PARTIAL.
# --------------------------------------------------------------------- #
_FINDING_SPECS = [
    ("A.8.24", "encryption", "s3-bucket-no-encryption", "bucket-2", FindingStatus.FAIL, Severity.CRITICAL, 1),
    ("A.8.24", "encryption", "rds-storage-not-encrypted", "customers-db", FindingStatus.FAIL, Severity.HIGH, 2),
    ("A.8.24", "encryption", "kms-key-rotation", "kms-1", FindingStatus.INDETERMINATE, Severity.MEDIUM, 3),
    ("A.5.15", "iam", "iam-user-no-mfa", "user-1", FindingStatus.FAIL, Severity.HIGH, 4),
    ("A.5.15", "iam", "iam-root-access-key", "root", FindingStatus.PASS, Severity.LOW, 5),
    ("A.8.20", "network", "sg-open-to-world", "sg-1", FindingStatus.FAIL, Severity.CRITICAL, 6),
    ("A.8.20", "network", "nacl-allows-unrestricted-ingress", "acl-9", FindingStatus.UNKNOWN, Severity.MEDIUM, 7),
    ("A.8.15", "logging", "cloudtrail-enabled", "trail-1", FindingStatus.PASS, Severity.MEDIUM, 8),
    ("A.8.15", "logging", "cloudtrail-multi-region", "trail-1", FindingStatus.PASS, Severity.LOW, 9),
    ("A.8.9", "storage", "s3-bucket-public", "bucket-1", FindingStatus.FAIL, Severity.CRITICAL, 10),
    ("A.8.9", "storage", "s3-bucket-versioning", "bucket-3", FindingStatus.PASS, Severity.LOW, 11),
]

_findings = InMemoryFindingQueryRepository()
_SCAN_KEY = f"{DEMO_TENANT}|aws|111122223333|us-east-1|B"
for control, domain, rule, resource, status, severity, hours in _FINDING_SPECS:
    ts = _NOW - timedelta(hours=hours)
    logical = f"{DEMO_TENANT}:111122223333:{resource}:{rule}"
    _findings.add(
        Finding(
            id=FindingId(f"{logical}:{ts.isoformat()}"),
            tenant_id=_TENANT,
            resource_id=ResourceId(resource),
            rule_id=RuleId(rule),
            framework="iso_27001",
            control_id=control,
            domain=domain,
            status=status,
            severity=severity,
            evidence=Evidence(
                data={"encryption": "disabled", "public_access": "enabled", "resource": resource}
            ),
            detected_at=ts,
            scan_id=_SCAN_KEY,
            region="us-east-1",
            account_id="111122223333",
            logical_finding_id=logical,
        )
    )

_scores = InMemoryComplianceScoreRepository()
_scores.save_all(
    tenant_id=_TENANT,
    scores=[
        ComplianceScore(
            tenant_id=_TENANT, scope=ScoreScope.FRAMEWORK, scope_value="iso_27001",
            counts=ScoreCounts(passed=64, failed=12, indeterminate=6, critical=2, high=5, medium=7, low=4),
            computed_at=_NOW, scan_key=_SCAN_KEY,
        ),
        ComplianceScore(
            tenant_id=_TENANT, scope=ScoreScope.FRAMEWORK, scope_value="dnssi",
            counts=ScoreCounts(passed=41, failed=9, indeterminate=3, critical=1, high=4, medium=3, low=1),
            computed_at=_NOW, scan_key=_SCAN_KEY,
        ),
        ComplianceScore(
            tenant_id=_TENANT, scope=ScoreScope.TENANT, scope_value=None,
            counts=ScoreCounts(passed=105, failed=21, indeterminate=9, critical=3, high=9, medium=10, low=5),
            computed_at=_NOW, scan_key=_SCAN_KEY,
        ),
    ],
)

app.state.query_findings = QueryFindingsPage(_findings)
app.state.get_finding = GetFinding(_findings)
app.state.query_scores = QueryScores(_scores)
app.state.get_latest_score = GetLatestScore(_scores)


def _scan(key, provider, account, regions, status, started_delta, duration, counts, errors=()):
    started = _NOW - timedelta(minutes=started_delta)
    return Scan(
        tenant_id=_TENANT,
        scan_key=key,
        target=ScanTarget(provider=provider, account_id=account, regions=tuple(regions)),
        status=status,
        started_at=started,
        completed_at=(started + timedelta(seconds=duration)) if duration is not None else None,
        counts=counts,
        errors=tuple(errors),
    )


_SCANS = [
    _scan(f"{DEMO_TENANT}|aws|111122223333|us-east-1|A", CloudProvider.AWS, "111122223333", ["us-east-1"],
          ScanStatus.RUNNING, 3, None,
          ScanCounts(resource_count=142, finding_count=11, critical_count=2, high_count=4,
                     medium_count=3, low_count=2, pass_count=60, fail_count=11)),
    _scan(_SCAN_KEY, CloudProvider.AWS, "111122223333", ["us-east-1"],
          ScanStatus.COMPLETED, 90, 272,
          ScanCounts(resource_count=248, finding_count=18, critical_count=2, high_count=5,
                     medium_count=7, low_count=4, pass_count=131, fail_count=18, indeterminate_count=6)),
    _scan(f"{DEMO_TENANT}|azure|a1b2c3d4-e5f6|westeurope|C", CloudProvider.AZURE, "a1b2c3d4-e5f6", ["westeurope"],
          ScanStatus.PARTIAL, 400, 363,
          ScanCounts(resource_count=97, finding_count=12, critical_count=1, high_count=3,
                     medium_count=5, low_count=3, pass_count=44, fail_count=12, error_count=2),
          [ScanError(provider=CloudProvider.AZURE, service="keyvault", operation="list_keys",
                     error_code="AuthorizationFailed",
                     message="The client does not have authorization to perform this action.",
                     occurred_at=_NOW, retryable=False),
           ScanError(provider=CloudProvider.AZURE, service="monitor", operation="list_diagnostic_settings",
                     error_code="AuthorizationFailed", message="Insufficient privileges.",
                     occurred_at=_NOW, retryable=True)]),
    _scan(f"{DEMO_TENANT}|aws|444455556666|eu-west-1|D", CloudProvider.AWS, "444455556666", ["eu-west-1"],
          ScanStatus.FAILED, 1500, 68, ScanCounts(error_count=1),
          [ScanError(provider=CloudProvider.AWS, service="sts", operation="assume_role",
                     error_code="AccessDenied", message="Not authorized to perform sts:AssumeRole.",
                     occurred_at=_NOW, retryable=False)]),
    _scan(f"{DEMO_TENANT}|aws|777788889999|us-west-2|E", CloudProvider.AWS, "777788889999", [],
          ScanStatus.QUEUED, 5, None, ScanCounts()),
    _scan(f"{DEMO_TENANT}|azure|a1b2c3d4-e5f6|centralus|F", CloudProvider.AZURE, "a1b2c3d4-e5f6", ["centralus"],
          ScanStatus.COMPLETED, 4300, 235,
          ScanCounts(resource_count=61, finding_count=6, high_count=2, medium_count=3,
                     low_count=1, pass_count=30, fail_count=6)),
    _scan(f"{DEMO_TENANT}|aws|111122223333|us-east-1|G", CloudProvider.AWS, "111122223333", ["us-east-1"],
          ScanStatus.CANCELLED, 6000, 12, ScanCounts()),
]


class _ListScans:
    def execute(self, *, identity, limit=50, offset=0):
        return tuple(_SCANS[offset : offset + limit])


class _GetScan:
    def execute(self, *, identity, scan_key):
        return next((s for s in _SCANS if s.scan_key == scan_key), None)


app.state.list_scans = _ListScans()
app.state.get_scan = _GetScan()

print(
    f"[core-harness] issuer={_settings.issuer} audience={_settings.audience} "
    f"tenant={DEMO_TENANT} user={DEMO_EMAIL} "
    f"findings={len(_FINDING_SPECS)} scans={len(_SCANS)} cors={_origins or 'none'}",
    file=sys.stderr,
)
