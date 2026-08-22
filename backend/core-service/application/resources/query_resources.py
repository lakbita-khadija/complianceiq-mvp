"""Read-side use cases for resource snapshots.

These expose data the platform already collects, normalises, persists
and can query — and which no route reached. `ResourceSnapshotRepository`
has had `get_for_scan` and `get_resource_history` since Phase 4, fully
implemented against PostgreSQL and covered by persistence tests; the
only thing missing was a way to ask for them over HTTP.

So there is **no new business logic here**. Both use cases are the same
three lines every other read use case in this system is: check the role,
scope by the verified tenant, hand back domain objects. Anything more
would be inventing behaviour to fill a gap that is purely a wiring one.

Why the repository is not called directly from the router: the role
check and the tenant scoping are application concerns, and putting them
in a handler is how the fifth handler forgets one.
"""

from __future__ import annotations

from application.ports.auth import AuthenticatedIdentity, Role
from application.ports.persistence.repositories import ResourceSnapshotRepository
from domain.resources.models import NormalizedResource
from domain.shared.identifiers import ResourceId


class GetScanResources:
    """`GET /api/v1/scans/{scan_key}/resources`.

    What the scanner actually saw, for one scan. The inventory view a
    dashboard needs to answer "what is in my account", and the evidence
    view an auditor needs to answer "what was true when this finding was
    raised".
    """

    def __init__(self, repository: ResourceSnapshotRepository) -> None:
        self._repository = repository

    def execute(
        self, *, identity: AuthenticatedIdentity, scan_key: str
    ) -> tuple[NormalizedResource, ...]:
        identity.require_role(Role.READER)
        # Tenant from the VERIFIED identity. A scan_key from another
        # tenant returns empty rather than that tenant's resources —
        # the repository predicate, not a check here, is what enforces
        # it, exactly as it does for findings.
        return self._repository.get_for_scan(
            tenant_id=identity.tenant_id, scan_key=scan_key
        )


class GetResourceHistory:
    """`GET /api/v1/resources/{resource_id}/history`.

    One resource across scans, newest first. This is the History view:
    it answers "when did this bucket become public" by showing the
    snapshots either side of the change.

    Bounded by `limit` at the port, defaulting to 50, because a resource
    scanned hourly for a year has ~9000 snapshots and an unbounded read
    is how a detail page takes down a database.
    """

    def __init__(self, repository: ResourceSnapshotRepository) -> None:
        self._repository = repository

    def execute(
        self, *, identity: AuthenticatedIdentity, resource_id: str, limit: int = 50
    ) -> tuple[tuple[str, NormalizedResource], ...]:
        identity.require_role(Role.READER)
        return self._repository.get_resource_history(
            tenant_id=identity.tenant_id,
            resource_id=ResourceId(resource_id),
            limit=limit,
        )


__all__ = ["GetResourceHistory", "GetScanResources"]
