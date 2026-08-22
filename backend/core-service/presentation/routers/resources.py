"""``/api/v1`` resource inventory and history.

Two routes over data the platform already collected, normalised and
persisted, and which nothing could read back. `ResourceSnapshotRepository`
has implemented both queries since Phase 4; only the HTTP surface was
missing, which is why there is no new business logic behind either.

Both are deliberately **unpaginated**, and that is a bounded decision
rather than an oversight:

* a scan's resource set is bounded by the account being scanned, and is
  returned as one unit because a partial inventory is not a useful
  answer to "what is in my account";
* history is bounded by an explicit `limit` at the port, capped here.

If a tenant appears whose scans return tens of thousands of resources,
these become paginated the way `/findings` is — using the same
`PageResponse` envelope, so that change is additive for clients.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Path, Query, Request, status

from presentation.dependencies import CurrentIdentity
from presentation.errors import ApiError, ErrorCode
from presentation.schemas import (
    ErrorEnvelope,
    ResourceResource,
    ResourceSnapshotResource,
)

router = APIRouter(tags=["resources"])

#: Matches `ResourceSnapshotRepository.get_resource_history`'s own
#: default, and caps what a client can ask for. A resource scanned
#: hourly for a year has ~9000 snapshots; an unbounded detail page is
#: how a database falls over.
MAX_HISTORY = 200
DEFAULT_HISTORY = 50

_ERROR_RESPONSES: dict[int | str, dict] = {
    401: {"model": ErrorEnvelope, "description": "Missing or invalid credentials."},
    403: {"model": ErrorEnvelope, "description": "Lacking the 'reader' role."},
    422: {"model": ErrorEnvelope, "description": "Invalid parameter."},
}


def _use_case(request: Request, name: str):
    use_case = getattr(request.app.state, name, None)
    if use_case is None:
        raise ApiError(
            code=ErrorCode.SERVICE_UNAVAILABLE,
            message="resource snapshots are not available in this deployment",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return use_case


@router.get(
    "/scans/{scan_key}/resources",
    response_model=list[ResourceResource],
    responses=_ERROR_RESPONSES,
    summary="The resources one scan observed",
    description=(
        "Everything the scanner saw during this scan, for the **authenticated "
        "tenant**.\n\n"
        "This is the inventory view, and the evidence view: it answers 'what "
        "was actually true when that finding was raised', which a finding's "
        "own evidence summarises but does not reproduce.\n\n"
        "A `scan_key` belonging to another tenant returns an empty list rather "
        "than that tenant's resources — the query is scoped by the verified "
        "identity, and an empty result is indistinguishable from a scan that "
        "collected nothing.\n\n"
        "`attributes` is free-form and keyed by `resource_type`; treat it as "
        "display data, not as a stable contract."
    ),
)
def scan_resources(
    request: Request,
    identity: CurrentIdentity,
    scan_key: Annotated[str, Path(description="The scan's key, from /api/v1/scans.")],
) -> list[ResourceResource]:
    resources = _use_case(request, "get_scan_resources").execute(
        identity=identity, scan_key=scan_key
    )
    return [ResourceResource.of(resource) for resource in resources]


@router.get(
    "/resources/{resource_id}/history",
    response_model=list[ResourceSnapshotResource],
    responses=_ERROR_RESPONSES,
    summary="One resource's snapshots over time",
    description=(
        "How this resource looked at each scan that observed it, newest "
        "first, for the **authenticated tenant**.\n\n"
        "The History view: comparing consecutive entries is what answers "
        "'when did this bucket become public'. Each entry names the "
        f"`scan_key` that produced it.\n\nBounded by `limit` (default "
        f"{DEFAULT_HISTORY}, maximum {MAX_HISTORY}). An unknown resource "
        "returns an empty list, not a 404: a resource that has never been "
        "scanned and one that belongs to another tenant must not be "
        "distinguishable."
    ),
)
def resource_history(
    request: Request,
    identity: CurrentIdentity,
    resource_id: Annotated[str, Path(description="Provider-assigned resource id.")],
    limit: Annotated[
        int,
        Query(ge=1, le=MAX_HISTORY, description=f"Snapshots to return. Max {MAX_HISTORY}."),
    ] = DEFAULT_HISTORY,
) -> list[ResourceSnapshotResource]:
    history = _use_case(request, "get_resource_history").execute(
        identity=identity, resource_id=resource_id, limit=limit
    )
    return [
        ResourceSnapshotResource(scan_key=scan_key, resource=ResourceResource.of(resource))
        for scan_key, resource in history
    ]


__all__ = ["router"]
