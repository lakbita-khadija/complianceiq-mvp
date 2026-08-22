"""The status contract, asserted at the HTTP boundary.

The domain split the inconclusive finding status by cause. These tests
pin what that means for the two consumers that matter: an API client
filtering findings, and the AI Service reading the frozen contract.

The single most important property is the last class: an inconclusive
finding must never reach the AI Service, because that contract is
two-valued and the only way to emit one would be to *pick* pass or fail
for a check the scanner explicitly refused to decide. That is
laundering a data gap into a compliance verdict, and it is exactly what
the boundary exists to prevent.
"""

from __future__ import annotations

import pytest

from domain.findings.models import FindingStatus
from tests.api.conftest import TENANT_A, make_finding


@pytest.fixture()
def repo_with_every_status(findings_repo):
    """One finding per status, on the same tenant.

    Added to the shared repository rather than replacing it, so these
    tests exercise the same wiring every other API test does.
    """

    for status in (FindingStatus.UNKNOWN, FindingStatus.INDETERMINATE):
        findings_repo.add(
            make_finding(
                tenant=TENANT_A,
                resource=f"resource-{status.value}",
                rule=f"rule-{status.value}",
                status=status,
                suffix=f"-{status.value}",
                # An INDETERMINATE finding names the neighbour it could
                # not resolve; an UNKNOWN one has nothing to name.
                indeterminate=("neighbour-1",)
                if status is FindingStatus.INDETERMINATE
                else (),
            )
        )
    return findings_repo


class TestStatusFiltering:
    def test_unknown_is_an_accepted_filter_value(
        self, client, auth_headers, repo_with_every_status
    ) -> None:
        response = client.get("/api/v1/findings?status=unknown", headers=auth_headers)
        assert response.status_code == 200
        assert {i["status"] for i in response.json()["items"]} == {"unknown"}

    def test_indeterminate_is_still_an_accepted_filter_value(
        self, client, auth_headers, repo_with_every_status
    ) -> None:
        response = client.get(
            "/api/v1/findings?status=indeterminate", headers=auth_headers
        )
        assert response.status_code == 200
        assert {i["status"] for i in response.json()["items"]} == {"indeterminate"}

    def test_the_two_do_not_match_each_other(
        self, client, auth_headers, repo_with_every_status
    ) -> None:
        # The split, observable through the API. If the filter collapsed
        # them, each query would return both.
        unknown = client.get("/api/v1/findings?status=unknown", headers=auth_headers)
        indeterminate = client.get(
            "/api/v1/findings?status=indeterminate", headers=auth_headers
        )
        unknown_ids = {i["id"] for i in unknown.json()["items"]}
        indeterminate_ids = {i["id"] for i in indeterminate.json()["items"]}
        assert unknown_ids and indeterminate_ids
        assert not (unknown_ids & indeterminate_ids)

    def test_an_unrecognized_status_is_rejected_with_422(
        self, client, auth_headers
    ) -> None:
        response = client.get("/api/v1/findings?status=probably", headers=auth_headers)
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "validation_error"

    def test_the_rejection_names_the_permitted_values(
        self, client, auth_headers
    ) -> None:
        # A 422 that does not say what was allowed forces the caller to
        # guess, and guessing against an API is how clients end up
        # hard-coding the wrong vocabulary.
        body = client.get("/api/v1/findings?status=probably", headers=auth_headers).json()
        rendered = str(body).lower()
        assert "unknown" in rendered and "indeterminate" in rendered

    def test_status_filtering_stays_inside_the_tenant(
        self, client, token_factory, repo_with_every_status
    ) -> None:
        # A filter must never widen scope. Tenant B has none of these.
        headers = {"Authorization": f"Bearer {token_factory(tenant='globex')}"}
        body = client.get("/api/v1/findings?status=unknown", headers=headers).json()
        assert body["items"] == []


class TestStatusIsExposedFaithfully:
    def test_the_detail_endpoint_reports_the_exact_status(
        self, client, auth_headers, repo_with_every_status
    ) -> None:
        listed = client.get(
            "/api/v1/findings?status=unknown", headers=auth_headers
        ).json()["items"][0]
        detail = client.get(f"/api/v1/findings/{listed['id']}", headers=auth_headers)
        assert detail.json()["status"] == "unknown"

    def test_an_indeterminate_finding_names_its_unresolved_neighbour(
        self, client, auth_headers, repo_with_every_status
    ) -> None:
        # The evidence behind the status, so a consumer can check our
        # reasoning rather than take the verdict on trust.
        listed = client.get(
            "/api/v1/findings?status=indeterminate", headers=auth_headers
        ).json()["items"][0]
        detail = client.get(
            f"/api/v1/findings/{listed['id']}", headers=auth_headers
        ).json()
        assert detail["indeterminate_resources"] == ["neighbour-1"]

    def test_an_unknown_finding_names_no_neighbour(
        self, client, auth_headers, repo_with_every_status
    ) -> None:
        listed = client.get(
            "/api/v1/findings?status=unknown", headers=auth_headers
        ).json()["items"][0]
        detail = client.get(
            f"/api/v1/findings/{listed['id']}", headers=auth_headers
        ).json()
        assert detail["indeterminate_resources"] == []

    def test_the_openapi_document_publishes_the_full_vocabulary(self, client) -> None:
        # The AI Service generates its client from this document; a
        # missing enum value there becomes a client that cannot parse a
        # real response.
        schema = client.get("/openapi.json").json()
        rendered = str(schema)
        for value in (s.value for s in FindingStatus):
            assert f"'{value}'" in rendered or f'"{value}"' in rendered


class TestInconclusiveFindingsNeverReachTheAiContract:
    """The boundary that must not be crossed."""

    def test_the_ai_contract_list_omits_them(
        self, client, auth_headers, repo_with_every_status
    ) -> None:
        body = client.get("/api/v1/findings/ai-contract", headers=auth_headers).json()
        assert {i["status"] for i in body["items"]} <= {"pass", "fail"}

    def test_omission_does_not_silently_shrink_the_reported_total(
        self, client, auth_headers, repo_with_every_status
    ) -> None:
        # `total` reflects matches, `items` reflects representable ones.
        # A client that trusted len(items) == total would silently lose
        # findings, so the difference is deliberate and documented.
        body = client.get("/api/v1/findings/ai-contract", headers=auth_headers).json()
        assert body["total"] >= len(body["items"])

    @pytest.mark.parametrize("status", ["unknown", "indeterminate"])
    def test_fetching_one_by_id_is_a_409_not_a_coerced_verdict(
        self, client, auth_headers, repo_with_every_status, status
    ) -> None:
        listed = client.get(
            f"/api/v1/findings?status={status}", headers=auth_headers
        ).json()["items"][0]
        response = client.get(
            f"/api/v1/findings/{listed['id']}/ai-contract", headers=auth_headers
        )
        # Not a 200 with an invented status, and not a 404 pretending
        # the finding does not exist. It exists; it cannot be represented.
        assert response.status_code == 409
        assert response.json()["error"]["code"] == "validation_error"

    def test_the_rich_endpoint_still_serves_what_the_ai_one_refuses(
        self, client, auth_headers, repo_with_every_status
    ) -> None:
        # The finding is not hidden — only the two-valued projection of
        # it is refused. An operator must still be able to see the gap.
        listed = client.get(
            "/api/v1/findings?status=unknown", headers=auth_headers
        ).json()["items"][0]
        assert (
            client.get(f"/api/v1/findings/{listed['id']}", headers=auth_headers).status_code
            == 200
        )

    def test_no_ai_contract_item_carries_a_credential_shaped_key(
        self, client, auth_headers, repo_with_every_status
    ) -> None:
        body = client.get("/api/v1/findings/ai-contract", headers=auth_headers).json()
        forbidden = ("secret", "password", "token", "credential", "access_key", "private_key")
        for item in body["items"]:
            for key in item:
                assert not any(f in key.lower() for f in forbidden), key
