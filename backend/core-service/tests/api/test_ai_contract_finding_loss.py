"""D1 — findings must not disappear on the way to the AI Service.

The traceability audit found two rules whose findings never reached
`/findings/ai-contract`:

* `azure-privileged-role-assigned-at-subscription-scope` (`identity`)
* `rds-automated-backups-disabled` (`resilience`)

Both carried a `domain` outside the AI boundary's closed `RiskDomain`
vocabulary, so translation raised — and the list route answered that
raise with a bare `continue`. The findings were dropped from the page
with no error, no log line and no count. A high-severity
subscription-wide privilege finding arrived at the AI Service as
*absent*, which is indistinguishable from "no such risk exists".

Two independent fixes, tested independently here, because either alone
leaves a hole:

1. **The rules were re-tagged** to vocabulary the boundary carries, so
   these two findings now cross. Tested against the REAL rule catalog,
   not hand-built values — the old tests all passed precisely because
   they invented in-vocabulary findings.
2. **The list route no longer swallows a vocabulary failure.** If some
   future rule diverges again, it is a loud 409 naming the finding, not
   a silently short page. Only `InconclusiveFinding` — the case the
   contract genuinely defines as omitted — is still skipped.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from contracts.ai_service.translation import finding_to_contract
from contracts.errors import InconclusiveFinding, UnmappableVocabulary
from domain.findings.models import FindingStatus
from infrastructure.persistence.memory.repositories import InMemoryFindingQueryRepository
from infrastructure.rules.yaml_rule_catalog import YamlRuleCatalog
from tests.api.conftest import TENANT_A, make_finding

REPO_ROOT = Path(__file__).resolve().parents[2]

#: The two rules the audit found being dropped.
LOST_RULES = (
    "azure-privileged-role-assigned-at-subscription-scope",
    "rds-automated-backups-disabled",
)


@pytest.fixture(scope="module")
def shipped_rules():
    rules: list = []
    for directory in sorted(d for d in (REPO_ROOT / "rules").iterdir() if d.is_dir()):
        rules.extend(YamlRuleCatalog(directory).load())
    return {str(r.id): r for r in rules}


def finding_from_rule(rule, **kwargs):
    """A finding carrying the rule's REAL framework/control/domain.

    The point of the whole file. `make_finding`'s defaults are
    in-vocabulary, so a test using them proves nothing about a rule whose
    catalog entry is not.
    """

    return make_finding(
        rule=str(rule.id),
        framework=rule.framework,
        domain=rule.domain,
        **kwargs,
    )


# ---------------------------------------------------------------------
# 1. The ACL accepts both findings
# ---------------------------------------------------------------------


class TestThePreviouslyLostFindingsTranslate:
    @pytest.mark.parametrize("rule_id", LOST_RULES)
    def test_a_finding_from_the_real_rule_crosses_the_boundary(
        self, shipped_rules, rule_id
    ) -> None:
        rule = shipped_rules[rule_id]
        contract = finding_to_contract(
            finding_from_rule(rule, resource=f"res-{rule_id}", status=FindingStatus.FAIL)
        )
        assert contract.framework.value == rule.framework
        assert contract.domain.value == rule.domain
        assert contract.control_id == "A.8.24"  # from make_finding, not the rule

    @pytest.mark.parametrize("rule_id", LOST_RULES)
    def test_it_translates_on_a_pass_as_well_as_a_fail(
        self, shipped_rules, rule_id
    ) -> None:
        # A dropped PASS is just as wrong as a dropped FAIL: it makes the
        # AI Service's picture of what was checked incomplete.
        rule = shipped_rules[rule_id]
        contract = finding_to_contract(
            finding_from_rule(rule, resource="res-pass", status=FindingStatus.PASS)
        )
        assert contract.status.value == "pass"


# ---------------------------------------------------------------------
# 2. They reach the HTTP surface
# ---------------------------------------------------------------------


@pytest.fixture()
def findings_repo(shipped_rules):
    """Overrides the shared fixture with the two once-lost findings.

    Deliberately only these two, so a page that drops one is a count
    mismatch rather than a needle in a haystack.
    """

    repo = InMemoryFindingQueryRepository()
    repo.add(
        *(
            finding_from_rule(
                shipped_rules[rule_id],
                resource=f"res-{i}",
                suffix=f"-{i}",
            )
            for i, rule_id in enumerate(LOST_RULES)
        )
    )
    return repo


class TestBothFindingsReachTheApi:
    def test_they_are_visible_on_the_plain_findings_route(
        self, client, auth_headers
    ) -> None:
        body = client.get("/api/v1/findings", headers=auth_headers).json()
        assert {item["rule_id"] for item in body["items"]} == set(LOST_RULES)

    def test_they_are_visible_on_the_ai_contract_list(self, client, auth_headers) -> None:
        """The assertion the defect would have failed.

        Before the fix this returned `{"items": [], "total": 2}` — a page
        reporting two findings and carrying none.
        """

        response = client.get("/api/v1/findings/ai-contract", headers=auth_headers)
        assert response.status_code == 200
        body = response.json()
        assert {item["rule_id"] for item in body["items"]} == set(LOST_RULES)
        assert len(body["items"]) == body["total"] == 2

    @pytest.mark.parametrize("index,rule_id", list(enumerate(LOST_RULES)))
    def test_each_is_fetchable_on_the_ai_contract_detail_route(
        self, client, auth_headers, index, rule_id
    ) -> None:
        # Before the fix this route returned 409 for both.
        logical = f"{TENANT_A!s}:111111111111:res-{index}:{rule_id}"
        finding_id = f"{logical}:2026-06-01T12:00:00+00:00-{index}"
        response = client.get(
            f"/api/v1/findings/{finding_id}/ai-contract", headers=auth_headers
        )
        assert response.status_code == 200, response.json()
        assert response.json()["rule_id"] == rule_id

    def test_the_page_carries_every_finding_it_counts(self, client, auth_headers) -> None:
        """The invariant the silent `continue` broke, stated generally.

        `total` comes from the query and `items` from the projection, so
        a projection that drops rows makes the envelope lie. This is the
        property worth holding, independent of which rules exist.
        """

        body = client.get("/api/v1/findings/ai-contract", headers=auth_headers).json()
        assert len(body["items"]) == body["total"]
        assert body["has_more"] is False


# ---------------------------------------------------------------------
# 3. The route no longer swallows a vocabulary failure
# ---------------------------------------------------------------------


class TestAVocabularyFailureIsLoud:
    """Defence in depth: rules are guarded at authoring time
    (`tests/unit/contracts/test_catalog_vocabulary_guard.py`), and the
    route is guarded here in case one ever slips past."""

    def test_the_two_refusals_are_distinguishable_types(self, shipped_rules) -> None:
        # The whole fix rests on being able to tell them apart. If they
        # collapse back into one type, the route cannot choose correctly
        # and the silent drop returns.
        with pytest.raises(InconclusiveFinding):
            finding_to_contract(make_finding(status=FindingStatus.UNKNOWN))
        with pytest.raises(UnmappableVocabulary):
            finding_to_contract(make_finding(domain="not_a_real_domain"))

        assert not issubclass(InconclusiveFinding, UnmappableVocabulary)
        assert not issubclass(UnmappableVocabulary, InconclusiveFinding)

    def test_an_untranslatable_finding_makes_the_list_route_409(
        self, client, auth_headers, findings_repo
    ) -> None:
        findings_repo.add(
            make_finding(resource="rogue", domain="not_a_real_domain", suffix="-rogue")
        )
        response = client.get("/api/v1/findings/ai-contract", headers=auth_headers)
        assert response.status_code == 409

    def test_the_error_names_the_finding_so_the_defect_is_findable(
        self, client, auth_headers, findings_repo
    ) -> None:
        findings_repo.add(
            make_finding(resource="rogue", domain="not_a_real_domain", suffix="-rogue")
        )
        message = client.get(
            "/api/v1/findings/ai-contract", headers=auth_headers
        ).json()["error"]["message"]
        assert "not_a_real_domain" in message
        assert "rogue" in message

    def test_an_inconclusive_finding_is_still_omitted_not_an_error(
        self, client, auth_headers, findings_repo
    ) -> None:
        """The other half, and the reason a blanket `raise` would be wrong.

        `unknown`/`indeterminate` findings have no verdict to carry. The
        contract defines them as omitted from this view, `/findings`
        still shows them, and omitting invents nothing. Turning these
        into errors would break the route for the normal case.
        """

        findings_repo.add(
            make_finding(
                resource="inconclusive",
                status=FindingStatus.INDETERMINATE,
                suffix="-i",
            ),
            make_finding(
                resource="unknowable", status=FindingStatus.UNKNOWN, suffix="-u"
            ),
        )
        response = client.get("/api/v1/findings/ai-contract", headers=auth_headers)
        assert response.status_code == 200
        assert {item["rule_id"] for item in response.json()["items"]} == set(LOST_RULES)
