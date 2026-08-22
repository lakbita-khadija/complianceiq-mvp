"""The Finding contract — status semantics, identity, and the AI boundary.

The Finding is the boundary between the scanner and everything that
consumes it: the API, the frontend, compliance reporting, and the
separate AI/RAG service. These tests pin the properties that boundary
depends on.

The load-bearing one is the **status split**. The rule evaluator is
three-valued (Kleene), but "inconclusive" had two causes collapsed into
one status, and they need different fixes:

* ``UNKNOWN`` — the rule needed a field on *this resource* and could not
  read it. Fix: a permission, or the collector.
* ``INDETERMINATE`` — the rule traversed to a *neighbour* that was never
  enumerated, or could not itself be evaluated. Fix: widen scan scope.

An operator told only "indeterminate" cannot tell which problem they
have. Both remain inconclusive, and neither is ever a pass — that
invariant is older than the split and is re-asserted here.
"""

from __future__ import annotations

from datetime import datetime, timezone

import pytest

from application.rules.evaluate_rules import EvaluateRules
from contracts.errors import ContractTranslationError
from contracts.ai_service.translation import finding_to_contract
from domain.compliance.scoring import tally
from domain.findings.models import Evidence, Finding, FindingStatus
from domain.resources.models import NormalizedResource, ResourceRelationship
from domain.rules.rule import Rule
from domain.shared.enums import CloudProvider, RelationshipType, Severity
from domain.shared.identifiers import FindingId, ResourceId, RuleId, TenantId
from domain.shared.unknown import UNKNOWN

TENANT = TenantId("acme")
OTHER_TENANT = TenantId("globex")
NOW = datetime(2026, 1, 1, tzinfo=timezone.utc)
ACCOUNT = "111111111111"


class FakeCatalog:
    def __init__(self, rules):
        self._rules = tuple(rules)

    def load(self):
        return self._rules


def rule(rule_id="r-1", *, condition, applies_to="thing", version="1.0.0"):
    return Rule(
        id=RuleId(rule_id),
        applies_to_resource_type=applies_to,
        framework="iso_27001",
        control_id="A.8.20",
        domain="storage",
        severity=Severity.HIGH,
        condition=condition,
        version=version,
    )


def resource(rid="res-1", *, rtype="thing", attributes=None, relationships=(), tenant=TENANT):
    return NormalizedResource(
        resource_id=ResourceId(rid),
        resource_type=rtype,
        cloud_provider=CloudProvider.AWS,
        tenant_id=tenant,
        region="us-east-1",
        attributes=attributes or {},
        tags={},
        relationships=relationships,
        collected_at=NOW,
        account_id=ACCOUNT,
    )


def evaluate(rules, resources, *, tenant=TENANT, scan_id="scan-1", graph=None):
    return EvaluateRules(FakeCatalog(rules)).evaluate(
        tenant_id=tenant,
        resources=resources,
        detected_at=NOW,
        scan_id=scan_id,
        graph=graph,
    )


def finding(*, status=FindingStatus.FAIL, tenant=TENANT, fid="f-1"):
    return Finding(
        id=FindingId(fid),
        tenant_id=tenant,
        resource_id=ResourceId("res-1"),
        rule_id=RuleId("r-1"),
        framework="iso_27001",
        control_id="A.8.20",
        domain="storage",
        status=status,
        severity=Severity.HIGH,
        evidence=Evidence(data={"observed": True}),
        detected_at=NOW,
    )


# ---------------------------------------------------------------------
# Status vocabulary
# ---------------------------------------------------------------------


class TestStatusVocabulary:
    def test_the_vocabulary_is_exactly_four_values(self) -> None:
        assert {s.value for s in FindingStatus} == {
            "pass",
            "fail",
            "unknown",
            "indeterminate",
        }

    @pytest.mark.parametrize("status", [FindingStatus.PASS, FindingStatus.FAIL])
    def test_pass_and_fail_are_determinate(self, status) -> None:
        assert status.is_determinate
        assert not status.is_inconclusive

    @pytest.mark.parametrize(
        "status", [FindingStatus.UNKNOWN, FindingStatus.INDETERMINATE]
    )
    def test_unknown_and_indeterminate_are_inconclusive(self, status) -> None:
        assert status.is_inconclusive
        assert not status.is_determinate

    def test_unknown_and_indeterminate_are_not_the_same_value(self) -> None:
        # The whole point of the split. A test asserting only
        # `is_inconclusive` would pass even if they were collapsed.
        assert FindingStatus.UNKNOWN is not FindingStatus.INDETERMINATE
        assert FindingStatus.UNKNOWN.value != FindingStatus.INDETERMINATE.value

    def test_not_applicable_is_deliberately_absent(self) -> None:
        # Findings are only created when the rule applies to the
        # resource type, so a non-applicable pair produces no finding at
        # all — there is nothing for such a status to describe. Adding
        # an enum value nothing can emit would be dead data. Recorded in
        # docs/architecture/finding-contract.md §3.
        assert "not_applicable" not in {s.value for s in FindingStatus}


# ---------------------------------------------------------------------
# Which cause produces which status
# ---------------------------------------------------------------------


class TestInconclusiveCauseIsDiscriminated:
    ATTRIBUTE_RULE = {"field": "encrypted", "operator": "is_true"}

    def test_a_missing_attribute_is_unknown(self) -> None:
        findings = evaluate([rule(condition=self.ATTRIBUTE_RULE)], [resource()])
        assert findings[0].status is FindingStatus.UNKNOWN

    def test_an_unreadable_attribute_is_unknown(self) -> None:
        findings = evaluate(
            [rule(condition=self.ATTRIBUTE_RULE)],
            [resource(attributes={"encrypted": UNKNOWN})],
        )
        assert findings[0].status is FindingStatus.UNKNOWN

    def test_unknown_names_no_indeterminate_resources(self) -> None:
        # The discriminator itself, asserted directly: UNKNOWN means
        # nothing outside the resource was consulted and found wanting.
        findings = evaluate([rule(condition=self.ATTRIBUTE_RULE)], [resource()])
        assert findings[0].indeterminate_resources == ()

    def test_an_unenumerated_neighbour_is_indeterminate(self) -> None:
        from application.graph.build_resource_graph import BuildResourceGraph

        subject = resource(
            relationships=(
                ResourceRelationship(
                    target_resource_id=ResourceId("neighbour-1"),
                    relationship_type=RelationshipType.ATTACHED_TO,
                ),
            )
        )
        condition = {
            "relationship": "attached_to",
            "direction": "outgoing",
            "target_type": "thing",
            "where": self.ATTRIBUTE_RULE,
        }
        graph = BuildResourceGraph().build(tenant_id=TENANT, resources=[subject])
        findings = evaluate([rule(condition=condition)], [subject], graph=graph)
        assert findings[0].status is FindingStatus.INDETERMINATE

    def test_indeterminate_names_the_unresolved_neighbour(self) -> None:
        # A consumer must be able to check our reasoning rather than
        # take the status on trust.
        from application.graph.build_resource_graph import BuildResourceGraph

        subject = resource(
            relationships=(
                ResourceRelationship(
                    target_resource_id=ResourceId("neighbour-1"),
                    relationship_type=RelationshipType.ATTACHED_TO,
                ),
            )
        )
        condition = {
            "relationship": "attached_to",
            "direction": "outgoing",
            "target_type": "thing",
            "where": self.ATTRIBUTE_RULE,
        }
        graph = BuildResourceGraph().build(tenant_id=TENANT, resources=[subject])
        result = evaluate([rule(condition=condition)], [subject], graph=graph)[0]
        assert result.indeterminate_resources == ("neighbour-1",)

    def test_the_split_is_deterministic(self) -> None:
        rules = [rule(condition=self.ATTRIBUTE_RULE)]
        first = evaluate(rules, [resource()])
        second = evaluate(rules, [resource()])
        assert [f.status for f in first] == [f.status for f in second]


# ---------------------------------------------------------------------
# No hidden compliance
# ---------------------------------------------------------------------


class TestInconclusiveIsNeverCompliance:
    def test_neither_inconclusive_status_counts_toward_the_denominator(self) -> None:
        counts = tally(
            [
                finding(status=FindingStatus.PASS, fid="f-1"),
                finding(status=FindingStatus.FAIL, fid="f-2"),
                finding(status=FindingStatus.UNKNOWN, fid="f-3"),
                finding(status=FindingStatus.INDETERMINATE, fid="f-4"),
            ]
        )
        assert counts.passed == 1
        assert counts.failed == 1
        # Both inconclusive causes land in one bucket: a score only
        # cares THAT there was no verdict, never why.
        assert counts.indeterminate == 2
        assert counts.determinate == 2

    def test_an_estate_of_only_inconclusive_findings_scores_nothing(self) -> None:
        # Not 100%. "We could not check anything" must never render as
        # "everything is fine" — the failure mode three-valued logic
        # exists to prevent.
        counts = tally(
            [
                finding(status=FindingStatus.UNKNOWN, fid="f-1"),
                finding(status=FindingStatus.INDETERMINATE, fid="f-2"),
            ]
        )
        assert counts.determinate == 0


# ---------------------------------------------------------------------
# Identity
# ---------------------------------------------------------------------


class TestFindingIdentity:
    """Two tiers, and the distinction is the contract's spine.

    ``logical_finding_id`` answers "does this compliance issue exist?"
    ``id`` answers "which scan observed it?" A consumer that conflated
    them would either lose history or report the same issue as new on
    every scan.
    """

    CONDITION = {"field": "public", "operator": "is_true"}

    def test_the_logical_id_is_stable_across_scans(self) -> None:
        rules = [rule(condition=self.CONDITION)]
        res = [resource(attributes={"public": True})]
        first = evaluate(rules, res, scan_id="scan-1")[0]
        second = evaluate(rules, res, scan_id="scan-2")[0]
        assert first.logical_finding_id == second.logical_finding_id

    def test_the_observation_id_changes_across_scans(self) -> None:
        rules = [rule(condition=self.CONDITION)]
        res = [resource(attributes={"public": True})]
        first = evaluate(rules, res, scan_id="scan-1")[0]
        second = evaluate(rules, res, scan_id="scan-2")[0]
        assert first.id != second.id

    def test_a_repeated_scan_is_byte_identical(self) -> None:
        # Determinism: the same scan id over the same input produces the
        # same finding, or nothing downstream can be diffed.
        rules = [rule(condition=self.CONDITION)]
        res = [resource(attributes={"public": True})]
        assert evaluate(rules, res)[0] == evaluate(rules, res)[0]

    def test_the_logical_id_separates_tenants(self) -> None:
        rules = [rule(condition=self.CONDITION)]
        mine = evaluate(rules, [resource(attributes={"public": True})], tenant=TENANT)[0]
        theirs = evaluate(
            rules,
            [resource(attributes={"public": True}, tenant=OTHER_TENANT)],
            tenant=OTHER_TENANT,
        )[0]
        assert mine.logical_finding_id != theirs.logical_finding_id
        assert mine.id != theirs.id

    def test_the_logical_id_separates_rules(self) -> None:
        res = [resource(attributes={"public": True})]
        a = evaluate([rule("rule-a", condition=self.CONDITION)], res)[0]
        b = evaluate([rule("rule-b", condition=self.CONDITION)], res)[0]
        assert a.logical_finding_id != b.logical_finding_id

    def test_the_logical_id_separates_resources(self) -> None:
        rules = [rule(condition=self.CONDITION)]
        a = evaluate(rules, [resource("res-a", attributes={"public": True})])[0]
        b = evaluate(rules, [resource("res-b", attributes={"public": True})])[0]
        assert a.logical_finding_id != b.logical_finding_id

    def test_a_rule_version_bump_does_not_fork_the_logical_identity(self) -> None:
        """The same control on the same resource is the same issue.

        Rule version is recorded on the observation, not baked into the
        logical id. Were it baked in, editing a rule's text would
        resolve every open finding and immediately reopen an identical
        one — destroying the history the logical id exists to preserve.
        """

        res = [resource(attributes={"public": True})]
        v1 = evaluate([rule(condition=self.CONDITION, version="1.0.0")], res)[0]
        v2 = evaluate([rule(condition=self.CONDITION, version="2.0.0")], res)[0]
        assert v1.logical_finding_id == v2.logical_finding_id
        assert (v1.rule_version, v2.rule_version) == ("1.0.0", "2.0.0")

    def test_the_status_does_not_change_the_identity(self) -> None:
        # A finding that flips FAIL -> PASS is the same issue, resolved
        # — not a different issue. Identity must not encode the verdict.
        rules = [rule(condition=self.CONDITION)]
        failing = evaluate(rules, [resource(attributes={"public": True})])[0]
        passing = evaluate(rules, [resource(attributes={"public": False})])[0]
        assert failing.status is not passing.status
        assert failing.logical_finding_id == passing.logical_finding_id


# ---------------------------------------------------------------------
# The AI boundary
# ---------------------------------------------------------------------


class TestAiBoundaryRefusesToReinterpret:
    """The AI must never see a status it would have to guess at.

    The external contract is two-valued. Emitting an inconclusive
    finding across it would mean choosing ``pass`` or ``fail`` for a
    result the scanner explicitly refused to decide — laundering a data
    gap into a compliance verdict.
    """

    @pytest.mark.parametrize(
        "status", [FindingStatus.UNKNOWN, FindingStatus.INDETERMINATE]
    )
    def test_an_inconclusive_finding_cannot_cross_the_boundary(self, status) -> None:
        with pytest.raises(ContractTranslationError):
            finding_to_contract(finding(status=status))

    @pytest.mark.parametrize("status", [FindingStatus.PASS, FindingStatus.FAIL])
    def test_a_determinate_finding_crosses_unchanged(self, status) -> None:
        contract = finding_to_contract(finding(status=status))
        assert contract.status.value == status.value

    def test_the_refusal_is_loud_not_silent(self) -> None:
        # A silent drop would be worse than an error: the AI would
        # simply never learn the finding existed, and nobody would know.
        with pytest.raises(ContractTranslationError) as exc_info:
            finding_to_contract(finding(status=FindingStatus.UNKNOWN))
        assert "unknown" in str(exc_info.value).lower()

    def test_the_external_contract_stays_two_valued(self) -> None:
        # If a third value were ever added there, the guard above would
        # start letting inconclusive findings through.
        from contracts.ai_service.enums import ExternalFindingStatus

        assert {s.value for s in ExternalFindingStatus} == {"pass", "fail"}

    def test_the_contract_carries_no_credential_shaped_field(self) -> None:
        contract = finding_to_contract(finding())
        payload = contract.to_payload()
        forbidden = (
            "secret",
            "password",
            "token",
            "credential",
            "access_key",
            "private_key",
            "session",
        )
        for key in payload:
            assert not any(f in key.lower() for f in forbidden), key

    def test_the_contract_exposes_no_internal_object(self) -> None:
        # Everything crossing the boundary must be a plain, serializable
        # value — never a domain entity, an ORM row, or an SDK client.
        import json

        payload = finding_to_contract(finding()).to_payload()
        json.dumps(payload, default=str)
        for key, value in payload.items():
            assert isinstance(value, (str, int, float, bool, dict, list, type(None))), key
