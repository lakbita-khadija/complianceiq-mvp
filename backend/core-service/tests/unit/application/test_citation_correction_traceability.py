"""Phase 6 — a citation correction must be traceable, and must not fork identity.

Thirteen rules had their primary ISO control corrected. Two things had
to be true at once, and they pull in opposite directions:

1. **Identity must not change.** A finding is "this rule, on this
   resource, for this tenant" — correcting which control it cites does
   not make it a different problem. If identity moved, every corrected
   rule's history would appear to resolve and a fresh issue appear the
   same day, for thirteen rules at once.

2. **History must stay distinguishable.** An auditor looking at a
   finding from before the correction and one from after must be able to
   tell why they cite different controls, without being told.

The mechanism is the one that already existed rather than a new one:
`Rule.version` flows into `Finding.rule_version`, is persisted per
finding row, and is **not** part of `logical_finding_id`. Bumping it on
each corrected rule marks the boundary for free — no schema change, no
migration, no backfill, no new versioning concept.

This file proves both halves against the real evaluator.
"""

from __future__ import annotations

from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path

import pytest

from application.rules.evaluate_rules import EvaluateRules
from domain.resources.models import NormalizedResource
from domain.shared.enums import CloudProvider
from domain.shared.identifiers import ResourceId, TenantId
from infrastructure.rules.yaml_rule_catalog import YamlRuleCatalog

REPO_ROOT = Path(__file__).resolve().parents[3]
TENANT = TenantId("acme")
NOW = datetime(2026, 6, 1, 12, 0, tzinfo=timezone.utc)

#: One corrected rule from each cluster, with a resource that trips it.
CORRECTED = {
    "s3-bucket-public": ("s3_bucket", {"public": True}, "A.8.3"),
    "iam-user-mfa-disabled": ("iam_user", {"mfa_active": False}, "A.8.5"),
}


@pytest.fixture(scope="module")
def shipped_rules():
    rules: list = []
    for directory in sorted(d for d in (REPO_ROOT / "rules").iterdir() if d.is_dir()):
        rules.extend(YamlRuleCatalog(directory).load())
    return {str(r.id): r for r in rules}


def resource(resource_type: str, attributes: dict) -> NormalizedResource:
    return NormalizedResource(
        tenant_id=TENANT,
        resource_id=ResourceId("res-1"),
        resource_type=resource_type,
        cloud_provider=CloudProvider.AWS,
        region="us-east-1",
        account_id="111111111111",
        attributes=attributes,
        tags={},
        relationships=(),
        collected_at=NOW,
    )


def evaluate(rule, resource_type, attributes):
    class _Catalog:
        def load(self):
            return (rule,)

    findings = EvaluateRules(_Catalog()).evaluate(
        tenant_id=TENANT,
        resources=(resource(resource_type, attributes),),
        detected_at=NOW,
    )
    assert len(findings) == 1
    return findings[0]


class TestTheCorrectionReachesTheFinding:
    @pytest.mark.parametrize("rule_id", sorted(CORRECTED))
    def test_the_finding_cites_the_corrected_control(self, shipped_rules, rule_id) -> None:
        resource_type, attributes, expected = CORRECTED[rule_id]
        finding = evaluate(shipped_rules[rule_id], resource_type, attributes)
        assert finding.control_id == expected
        assert finding.framework == "iso_27001"

    @pytest.mark.parametrize("rule_id", sorted(CORRECTED))
    def test_the_finding_carries_the_bumped_rule_version(
        self, shipped_rules, rule_id
    ) -> None:
        # The audit boundary only works if the version actually rides on
        # the finding. It does, and has since Phase 3B — which is why no
        # new mechanism was needed.
        rule = shipped_rules[rule_id]
        resource_type, attributes, _ = CORRECTED[rule_id]
        finding = evaluate(rule, resource_type, attributes)
        assert finding.rule_version == rule.version
        assert rule.version != "1.0.0", (
            f"{rule_id} was corrected but its version was not bumped, so a "
            "consumer cannot tell an old citation from a new one"
        )


class TestIdentityIsUnchangedByTheCorrection:
    """The half that would be catastrophic to get wrong."""

    @pytest.mark.parametrize("rule_id", sorted(CORRECTED))
    def test_the_logical_id_is_identical_before_and_after(
        self, shipped_rules, rule_id
    ) -> None:
        """Evaluated twice: once with the corrected rule, once with a
        reconstruction of the rule as it was before.

        Not a proxy — the pre-correction rule is rebuilt by putting the
        old control and version back, and both are run through the real
        evaluator.
        """

        rule = shipped_rules[rule_id]
        resource_type, attributes, _ = CORRECTED[rule_id]

        old_control = {"s3-bucket-public": "A.8.24", "iam-user-mfa-disabled": "A.5.17"}[rule_id]
        before = replace(rule, control_id=old_control, version="1.0.0")

        old_finding = evaluate(before, resource_type, attributes)
        new_finding = evaluate(rule, resource_type, attributes)

        assert old_finding.control_id != new_finding.control_id
        assert old_finding.rule_version != new_finding.rule_version
        # …and yet:
        assert old_finding.logical_finding_id == new_finding.logical_finding_id

    def test_the_logical_id_is_made_of_exactly_four_things(
        self, shipped_rules
    ) -> None:
        """Stated positively, so the reason it is safe is legible.

        tenant : account : resource : rule. No control, no framework, no
        version, no status. If any of those were added, this correction
        would have forked thirteen rules' history.
        """

        rule = shipped_rules["s3-bucket-public"]
        finding = evaluate(rule, "s3_bucket", {"public": True})
        assert finding.logical_finding_id == f"{TENANT!s}:111111111111:res-1:s3-bucket-public"
        for absent in (finding.control_id, finding.framework, rule.version):
            assert absent not in finding.logical_finding_id

    @pytest.mark.parametrize("rule_id", sorted(CORRECTED))
    def test_lifecycle_tracking_survives_the_correction(
        self, shipped_rules, rule_id
    ) -> None:
        """The consequence that matters operationally.

        Lifecycle state is keyed on `logical_finding_id`. Equal ids mean
        the reconciler treats the post-correction finding as the SAME
        issue still open — not as one resolved and one newly discovered.
        """

        from domain.scans.lifecycle import LogicalFinding

        rule = shipped_rules[rule_id]
        resource_type, attributes, _ = CORRECTED[rule_id]
        old_control = {"s3-bucket-public": "A.8.24", "iam-user-mfa-disabled": "A.5.17"}[rule_id]

        before = evaluate(replace(rule, control_id=old_control, version="1.0.0"),
                          resource_type, attributes)
        after = evaluate(rule, resource_type, attributes)

        tracked_before = LogicalFinding.first_observation(
            finding=before, provider=CloudProvider.AWS, seen_at=NOW, scan_key="scan-1"
        )
        tracked_after = LogicalFinding.first_observation(
            finding=after, provider=CloudProvider.AWS, seen_at=NOW, scan_key="scan-2"
        )
        assert tracked_before.logical_finding_id == tracked_after.logical_finding_id


class TestTheAuditBoundaryIsUsable:
    def test_every_corrected_rule_moved_off_its_initial_version(
        self, shipped_rules
    ) -> None:
        """All thirteen, not just the two evaluated above.

        A corrected rule left at its original version is invisible in the
        data: two findings citing different controls with the same
        rule_version and nothing to separate them.
        """

        from tests.unit.domain.test_compliance_mapping_quality import (
            TestThePrimaryMappingIsPinned,
        )

        for rule_id in TestThePrimaryMappingIsPinned.CORRECTED:
            rule = shipped_rules[rule_id]
            major, minor, _patch = rule.version.split(".")
            assert (int(major), int(minor)) > (1, 0), (
                f"{rule_id} is at {rule.version}; a corrected rule must carry a "
                "bumped version or the citation change leaves no trace"
            )

    def test_no_uncorrected_rule_was_bumped_for_no_reason(
        self, shipped_rules
    ) -> None:
        """A version bump has to mean something.

        If unrelated rules were bumped in the same change, the boundary
        stops being a signal — a consumer could no longer read "version
        changed" as "the citation may have changed". The IMDS rule is the
        deliberate control case: reviewed, left alone, not bumped.
        """

        assert shipped_rules["ec2-instance-imds-v1-allowed"].version == "1.0.0"
