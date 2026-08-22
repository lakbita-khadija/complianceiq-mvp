"""Quality invariants for the compliance mappings the product ships.

These are the guard rails for the progressive mapping work. The existing
suites prove the catalog *assembles*; this one proves the mappings inside
it are the kind a maintainer could defend in an audit:

- a ``verified`` claim names what it was checked against **and** pins a
  framework edition, because ``cis_aws 3.1`` without a version names
  different requirements in different benchmark editions;
- a ``proposed`` claim explains itself;
- ``nist_csf`` and ``nist_800_53`` stay separate documents;
- a rule does not restate the same control twice;
- adding secondary mappings never moved, renamed or dropped a rule's
  primary ``framework``/``control_id``, which is what actually reaches a
  ``Finding``.

Everything here runs against the **shipped** rules, not fixtures. A
mapping invariant that holds on hand-built rules and not on
``rules/**/*.yaml`` protects nothing.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from domain.compliance.catalog import UNVERSIONED, build_catalog
from domain.rules.rule import (
    MAPPING_PROPOSED,
    MAPPING_UNRESOLVED,
    MAPPING_VERIFIED,
)
from infrastructure.rules.yaml_rule_catalog import YamlRuleCatalog

REPO_ROOT = Path(__file__).resolve().parents[3]


@pytest.fixture(scope="module")
def real_rules():
    rules: list = []
    for directory in sorted(d for d in (REPO_ROOT / "rules").iterdir() if d.is_dir()):
        rules.extend(YamlRuleCatalog(directory).load())
    return tuple(rules)


@pytest.fixture(scope="module")
def catalog(real_rules):
    return build_catalog(real_rules)


class TestAVerifiedMappingIsAuditable:
    """`verified` is a technical review by the ComplianceIQ team.

    It is **not** a certification by ISO, CIS, NIST or the AICPA, and
    nothing in this repository may imply that it is. What the status
    does assert is falsifiable: a named document, edition and control,
    and a stated reason the rule's behaviour matches it. These tests
    check the falsifiability, which is the part code can check.
    """

    def test_every_verified_mapping_records_its_provenance(self, catalog) -> None:
        offenders = [
            f"{e.rule_id} -> {e.control}"
            for e in catalog.entries
            if e.status == MAPPING_VERIFIED and not (e.provenance or "").strip()
        ]
        assert offenders == []

    def test_every_verified_mapping_pins_a_framework_edition(self, catalog) -> None:
        """No `unversioned` verified mapping.

        `cis_aws 3.1` is "CloudTrail enabled in all regions" in v1.5.0
        and something else in an edition that renumbered. Claiming a
        verified mapping without saying which edition is claiming
        something unfalsifiable.
        """

        offenders = [
            f"{e.rule_id} -> {e.control}"
            for e in catalog.entries
            if e.status == MAPPING_VERIFIED and e.control.version == UNVERSIONED
        ]
        assert offenders == []

    def test_provenance_names_the_standards_body_or_document(self, catalog) -> None:
        # Weak on purpose: it cannot check that a human read the text,
        # only that the field is a citation rather than a shrug.
        vague = {"verified", "checked", "ok", "n/a", "-", "todo"}
        offenders = [
            f"{e.rule_id} -> {e.control}"
            for e in catalog.entries
            if e.status == MAPPING_VERIFIED
            and (len((e.provenance or "").split()) < 8 or (e.provenance or "").strip().lower() in vague)
        ]
        assert offenders == []

    def test_no_mapping_claims_external_certification(self, catalog) -> None:
        """`verified` means *we reviewed it*, never *they certified us*.

        A provenance string that reads as an accreditation would be a
        false claim about a third party, which is worse than an
        unresolved mapping.
        """

        forbidden = re.compile(
            r"\b(certified by|accredited|officially (?:approved|endorsed|certified)|"
            r"conformity assessment)\b",
            re.IGNORECASE,
        )
        offenders = [
            f"{e.rule_id} -> {e.control}"
            for e in catalog.entries
            for text in ((e.provenance or "") + " " + (e.rationale or ""),)
            if forbidden.search(text)
        ]
        assert offenders == []


class TestAProposedMappingExplainsItself:
    def test_every_proposed_mapping_carries_a_rationale(self, catalog) -> None:
        """`proposed` is the honest middle.

        It says: the relationship is real but one step removed, so a
        maintainer should decide. That is only useful if the reasoning
        is written down — otherwise it is an unresolved mapping wearing
        a better label.
        """

        offenders = [
            f"{e.rule_id} -> {e.control}"
            for e in catalog.entries
            if e.status == MAPPING_PROPOSED and not (e.rationale or "").strip()
        ]
        assert offenders == []

    def test_proposed_mappings_do_not_count_toward_coverage(self) -> None:
        """Asserted against a constructed catalog, not the shipped one.

        The shipped catalog cannot be relied on to contain a
        *proposed-only* control: `nist_csf PR.DS-01` was one after batch
        1, and batch 2 gave it a verified mapping from a different rule,
        which is exactly what should happen. Testing the property here
        instead of on live data means the guard keeps working no matter
        what the next batch maps.
        """

        from domain.compliance.catalog import build_catalog, coverage_by_framework
        from domain.rules.rule import FrameworkMapping, Rule
        from domain.shared.enums import Severity
        from domain.shared.identifiers import RuleId

        built = build_catalog(
            [
                Rule(
                    id=RuleId("only-proposed"),
                    framework="iso_27001",
                    control_id="A.8.24",
                    domain="storage",
                    severity=Severity.LOW,
                    condition={"field": "public", "operator": "is_true"},
                    framework_mappings=(
                        FrameworkMapping(
                            framework="nist_csf",
                            control="PR.DS-01",
                            version="2.0",
                            status=MAPPING_PROPOSED,
                            rationale="one step removed",
                        ),
                    ),
                )
            ]
        )
        csf = next(r for r in coverage_by_framework(built) if r.framework == "nist_csf")
        assert csf.proposed == 1
        assert csf.controls == 1
        assert csf.controls_with_a_verified_mapping == 0
        assert csf.coverage == 0.0

    def test_no_shipped_proposed_mapping_is_counted_as_verified(self, catalog) -> None:
        # The live half: a proposed entry never carries provenance-backed
        # verified status by accident.
        for entry in catalog.entries:
            if entry.status == MAPPING_PROPOSED:
                assert entry.status != MAPPING_VERIFIED
                assert entry.rationale


class TestTheTwoNistDocumentsStaySeparate:
    """`nist_csf` is not `nist_800_53`, and neither replaces the other."""

    def test_both_frameworks_are_present_under_their_own_ids(self, catalog) -> None:
        ids = {f.id for f in catalog.frameworks}
        assert "nist_csf" in ids
        assert "nist_800_53" in ids

    def test_no_control_id_appears_under_both(self, catalog) -> None:
        csf = {e.control.control_id for e in catalog.entries if e.control.framework == "nist_csf"}
        sp = {e.control.control_id for e in catalog.entries if e.control.framework == "nist_800_53"}
        assert csf and sp
        assert csf.isdisjoint(sp)

    def test_control_ids_match_each_documents_own_shape(self, catalog) -> None:
        """Structural, so a paste into the wrong framework is caught.

        CSF 2.0 subcategories are `FUNC.CAT-NN`; SP 800-53 Rev. 5
        controls are `FM-N` (optionally `(N)`). Neither shape can be
        mistaken for the other.
        """

        csf_shape = re.compile(r"^(GV|ID|PR|DE|RS|RC)\.[A-Z]{2}-\d{2}$")
        sp_shape = re.compile(r"^[A-Z]{2}-\d+(\(\d+\))?$")
        for entry in catalog.entries:
            if entry.control.framework == "nist_csf":
                assert csf_shape.match(entry.control.control_id), entry.control
            if entry.control.framework == "nist_800_53":
                assert sp_shape.match(entry.control.control_id), entry.control

    def test_every_referenced_framework_is_a_known_document(self, catalog) -> None:
        """A framework with no registry row is an invented one.

        The registry carries the document's name, jurisdiction and
        authority. If a mapping references an id nobody registered, the
        report renders `—` for all three, which is how a typo becomes a
        published framework.
        """

        unregistered = [f.id for f in catalog.frameworks if not f.name]
        assert unregistered == []


class TestBenchmarkEditionsAreNotGuessed:
    """A CIS section number without an edition names nothing.

    CIS renumbers between editions, so `cis_azure 3.7` identifies a
    position in a document nobody recorded. The AWS mappings could be
    verified because each was checked against a specific recommendation
    in v1.5.0 and pinned there. The Azure ones cannot be, because the
    starting edition is unknown — and guessing it would invent the
    reference. These tests hold that position from both sides.
    """

    def test_no_cis_azure_mapping_claims_verified(self, catalog) -> None:
        offenders = [
            f"{e.rule_id} -> {e.control}"
            for e in catalog.entries
            if e.control.framework == "cis_azure" and e.status == MAPPING_VERIFIED
        ]
        assert offenders == [], (
            "a cis_azure mapping claims verified; the benchmark edition this "
            "catalog targets has not been established — see the CIS AZURE "
            "EDITION NOTE in rules/azure/*.yaml"
        )

    def test_every_unresolved_cis_mapping_says_why(self, catalog) -> None:
        """An unresolved mapping still owes the reader a reason.

        Otherwise "unresolved" degrades into a shrug, and the next
        maintainer cannot tell an unchecked mapping from a checked-and-
        doubted one — the distinction that made `cis_aws 2.3.2` worth
        keeping rather than deleting.
        """

        offenders = [
            f"{e.rule_id} -> {e.control}"
            for e in catalog.entries
            if e.status == MAPPING_UNRESOLVED
            and e.control.framework.startswith("cis_")
            and not (e.rationale or "").strip()
        ]
        assert offenders == []

    def test_a_pinned_and_an_unpinned_edition_are_different_controls(
        self, catalog
    ) -> None:
        """Pinning must not silently merge with the unpinned rows.

        `cis_aws` appears under both `1.5.0` and `unversioned` while the
        migration is partial. Those are different `ControlRef`s by
        construction, so a verified v1.5.0 mapping cannot lend its status
        to an unversioned sibling with the same number.
        """

        pinned = {e.control.control_id for e in catalog.entries
                  if e.control.framework == "cis_aws" and e.control.version == "1.5.0"}
        unpinned = {e.control.control_id for e in catalog.entries
                    if e.control.framework == "cis_aws" and e.control.version == UNVERSIONED}
        assert pinned and unpinned, "the partial migration is what this test guards"

        for control_id in pinned & unpinned:
            still_unresolved = [
                e
                for e in catalog.entries
                if e.control.framework == "cis_aws"
                and e.control.version == UNVERSIONED
                and e.control.control_id == control_id
            ]
            assert all(e.status != MAPPING_VERIFIED for e in still_unresolved)


class TestNoFabricatedReferences:
    def test_no_rule_claims_a_moroccan_framework_mapping(self, real_rules) -> None:
        """DNSSI and Loi 05-20 are Tier 1 and deliberately unmapped.

        Their control/article numbering could not be established from a
        source in this environment. Inventing article numbers for a
        national legal instrument is the worst version of a fabricated
        mapping, so the honest state is zero mappings plus a documented
        gap — see `docs/reports/compliance-mapping-audit.md`.
        """

        claimed = {
            m.framework
            for rule in real_rules
            for m in rule.framework_mappings
        } | {rule.framework for rule in real_rules}
        for forbidden in ("dnssi", "loi_05_20", "loi_0520", "loi05_20"):
            assert forbidden not in claimed

    def test_no_mapping_reproduces_normative_text(self, catalog) -> None:
        """Provenance cites; it must not copy.

        Control *titles* are short identifiers and are quoted as such.
        A long verbatim block would be reproducing copyrighted normative
        text into the repository, which is not permitted regardless of
        how useful it would be.
        """

        for entry in catalog.entries:
            for text in (entry.provenance, entry.rationale):
                if not text:
                    continue
                for quoted in re.findall(r"[\"“]([^\"”]{0,400})[\"”]", text):
                    assert len(quoted.split()) <= 12, (
                        f"{entry.rule_id} -> {entry.control} quotes {len(quoted.split())} "
                        "words verbatim; cite the control, do not reproduce it"
                    )


class TestARuleDoesNotRestateTheSameControl:
    def test_the_shipped_catalog_has_no_duplicate_mappings(self, catalog) -> None:
        assert catalog.duplicates == ()

    def test_no_rule_lists_the_same_framework_control_twice(self, real_rules) -> None:
        """Checked on the YAML, not on the assembled catalog.

        `build_catalog` deduplicates and *reports* duplicates rather than
        raising, so a duplicate in a rule file would survive as a hygiene
        note. This catches it at the source.
        """

        for rule in real_rules:
            keys = [
                (m.framework, m.version or UNVERSIONED, m.control)
                for m in rule.framework_mappings
            ]
            assert len(keys) == len(set(keys)), f"{rule.id} lists a mapping twice"

    def test_a_secondary_restating_the_primary_merges_into_one_entry(self, catalog) -> None:
        """The merge, asserted on a real rule.

        `kms-key-rotation-disabled` audits its own primary
        (`iso_27001 A.8.24`) as a secondary mapping so the review can be
        recorded. That must upgrade the single primary entry, not create
        a second one — otherwise the control would be counted twice and
        coverage would inflate.
        """

        entries = catalog.entries_for_rule("kms-key-rotation-disabled")
        iso = [e for e in entries if e.control.framework == "iso_27001"]
        assert len(iso) == 1
        assert iso[0].primary is True
        assert iso[0].status == MAPPING_VERIFIED
        assert iso[0].provenance

    def test_a_secondary_naming_a_different_control_stays_separate(self, catalog) -> None:
        """The other half of the merge rule.

        `iam-user-mfa-disabled` maps to two ISO controls, `A.5.17` and
        `A.8.5`. Merging them would lose a control from the coverage
        denominator.

        Which of the two is *primary* flipped in the Cluster 2
        correction — A.8.5 Secure authentication is where MFA belongs,
        and A.5.17 Authentication information stayed as a secondary
        because it is still true, just not what the finding cites. The
        property under test is unchanged by that: two distinct controls,
        two distinct entries, exactly one primary.
        """

        iso = [
            e
            for e in catalog.entries_for_rule("iam-user-mfa-disabled")
            if e.control.framework == "iso_27001"
        ]
        assert {e.control.control_id for e in iso} == {"A.5.17", "A.8.5"}
        assert [e.primary for e in sorted(iso, key=lambda e: e.control.control_id)] == [
            False,  # A.5.17 — demoted to secondary by the correction
            True,  # A.8.5  — the corrected primary
        ]


class TestThePrimaryMappingIsPinned:
    """The primary is what reaches a `Finding`, so it may only change on purpose.

    `Finding.framework` and `Finding.control_id` are copied from the
    rule's primary fields. This class originally asserted that the
    mapping batches had *not* touched them, which was the right guard
    while the work was purely additive.

    The traceability correction changed thirteen of them deliberately, so
    the guard is now stated as a ledger rather than a freeze: every
    corrected rule records **old → new**, and every rule that was
    reviewed and left alone records that too. An accidental change still
    fails; a deliberate one has to be written down here to pass, which is
    the property worth keeping.
    """

    #: rule_id -> (framework, control_id) as it stands NOW.
    EXPECTED = {
        # Corrected — Cluster 1, A.8.24 Use of cryptography was wrong on
        # rules that read no cryptographic setting.
        "s3-bucket-public": ("iso_27001", "A.8.3"),
        "s3-bucket-public-access-block-disabled": ("iso_27001", "A.8.3"),
        "s3-bucket-policy-allows-public-access": ("iso_27001", "A.8.3"),
        "s3-bucket-publicly-exposed": ("iso_27001", "A.8.3"),
        "kms-key-policy-allows-public-access": ("iso_27001", "A.8.3"),
        "cloudtrail-logs-to-public-bucket": ("iso_27001", "A.8.3"),
        "azure-storage-account-allows-blob-public-access": ("iso_27001", "A.8.3"),
        "azure-storage-account-publicly-reachable": ("iso_27001", "A.8.3"),
        "azure-activity-log-exports-to-publicly-exposed-storage": ("iso_27001", "A.8.3"),
        # Corrected — Cluster 2, A.5.17 and A.8.5 were inverted in both
        # directions at once.
        "iam-user-mfa-disabled": ("iso_27001", "A.8.5"),
        "iam-root-account-mfa-disabled": ("iso_27001", "A.8.5"),
        "iam-user-access-key-without-mfa": ("iso_27001", "A.8.5"),
        "iam-user-multiple-active-access-keys": ("iso_27001", "A.5.17"),
        # Reviewed and left unchanged — A.8.24 is correct here.
        "kms-key-rotation-disabled": ("iso_27001", "A.8.24"),
        "rds-storage-not-encrypted": ("iso_27001", "A.8.24"),
        "s3-bucket-not-encrypted": ("iso_27001", "A.8.24"),
        "azure-storage-account-https-not-enforced": ("iso_27001", "A.8.24"),
        # Reviewed, imperfect, and deliberately NOT corrected — three
        # candidate controls were defensible and none established. See
        # the note above the rule in rules/aws/ec2.yaml.
        "ec2-instance-imds-v1-allowed": ("iso_27001", "A.8.20"),
        # Never in question.
        "security-group-ssh-open-to-world": ("iso_27001", "A.8.20"),
        "cloudtrail-logging-disabled": ("iso_27001", "A.8.15"),
    }

    #: The corrections, as old → new. Kept separately from EXPECTED so a
    #: reader can see what moved without diffing history, and so a
    #: reverted correction fails loudly instead of quietly.
    CORRECTED = {
        "s3-bucket-public": ("A.8.24", "A.8.3"),
        "s3-bucket-public-access-block-disabled": ("A.8.24", "A.8.3"),
        "s3-bucket-policy-allows-public-access": ("A.8.24", "A.8.3"),
        "s3-bucket-publicly-exposed": ("A.8.24", "A.8.3"),
        "kms-key-policy-allows-public-access": ("A.8.24", "A.8.3"),
        "cloudtrail-logs-to-public-bucket": ("A.8.24", "A.8.3"),
        "azure-storage-account-allows-blob-public-access": ("A.8.24", "A.8.3"),
        "azure-storage-account-publicly-reachable": ("A.8.24", "A.8.3"),
        "azure-activity-log-exports-to-publicly-exposed-storage": ("A.8.24", "A.8.3"),
        "iam-user-mfa-disabled": ("A.5.17", "A.8.5"),
        "iam-root-account-mfa-disabled": ("A.5.17", "A.8.5"),
        "iam-user-access-key-without-mfa": ("A.5.17", "A.8.5"),
        "iam-user-multiple-active-access-keys": ("A.8.5", "A.5.17"),
    }

    def test_each_pinned_rule_has_the_primary_the_ledger_records(
        self, real_rules
    ) -> None:
        by_id = {str(r.id): r for r in real_rules}
        for rule_id, expected in self.EXPECTED.items():
            rule = by_id[rule_id]
            assert (rule.framework, rule.control_id) == expected, rule_id

    def test_no_corrected_rule_still_carries_its_old_control(self, real_rules) -> None:
        by_id = {str(r.id): r for r in real_rules}
        for rule_id, (old, new) in self.CORRECTED.items():
            rule = by_id[rule_id]
            assert rule.control_id != old, f"{rule_id} reverted to {old}"
            assert rule.control_id == new

    def test_the_two_ledgers_agree(self) -> None:
        # A correction recorded in one and not the other is a
        # bookkeeping error that would let a real regression through.
        for rule_id, (_old, new) in self.CORRECTED.items():
            assert self.EXPECTED[rule_id][1] == new, rule_id

    def test_the_genuinely_cryptographic_rules_kept_a_8_24(self, real_rules) -> None:
        """The other half of Cluster 1, and the reason it was not a sweep.

        Ten rules still cite A.8.24 and all ten read a cryptographic
        setting. A blanket A.8.24 → A.8.3 replace would have been far
        easier and would have broken every one of them.
        """

        still = sorted(str(r.id) for r in real_rules if r.control_id == "A.8.24")
        assert still == [
            "azure-storage-account-https-not-enforced",
            "azure-storage-account-infrastructure-encryption-disabled",
            "azure-storage-account-weak-tls-version",
            "cloudtrail-not-encrypted-with-kms",
            "ec2-instance-root-volume-not-encrypted",
            "kms-key-not-customer-managed",
            "kms-key-pending-deletion",
            "kms-key-rotation-disabled",
            "rds-storage-not-encrypted",
            "s3-bucket-not-encrypted",
        ]

    def test_exactly_one_catalog_entry_per_rule_is_primary(self, catalog, real_rules) -> None:
        for rule in real_rules:
            primaries = [e for e in catalog.entries_for_rule(rule.id) if e.primary]
            assert len(primaries) == 1, f"{rule.id} has {len(primaries)} primary entries"

    def test_the_primary_entry_matches_the_rules_own_fields(self, catalog, real_rules) -> None:
        for rule in real_rules:
            primary = next(e for e in catalog.entries_for_rule(rule.id) if e.primary)
            assert primary.control.framework == rule.framework
            assert primary.control.control_id == rule.control_id

    def test_a_corrected_primary_is_verified_not_merely_asserted(self, catalog) -> None:
        """The invariant, restated for the post-correction world.

        This test used to assert the opposite: that `s3-bucket-public`
        kept `A.8.24` as an **unresolved** primary, because the audit
        believed the control wrong and would not silently bless it.

        That was correct while the fix was deferred. Now that it has
        landed, the same principle points the other way — a primary that
        was reviewed carefully enough to be *changed* must carry the
        review, not just the new value. So every corrected rule must have
        a restating secondary supplying provenance, which the catalog
        merges into the primary entry.

        A correction with no provenance would be exactly the unfalsifiable
        claim the status vocabulary exists to prevent, just with a better
        control id.
        """

        for rule_id in self.CORRECTED:
            entries = catalog.entries_for_rule(rule_id)
            primary = next(e for e in entries if e.primary)
            assert primary.status == MAPPING_VERIFIED, rule_id
            assert primary.provenance, rule_id

    def test_a_rule_left_uncorrected_does_not_claim_to_be_audited(self, catalog) -> None:
        """The original guard, still needed — now for the IMDS rule.

        `ec2-instance-imds-v1-allowed` keeps `A.8.20`, which the audit
        found imperfect, because three candidate controls were defensible
        and none was established. That is an honest unresolved state and
        must not present as a reviewed one.
        """

        entries = catalog.entries_for_rule("ec2-instance-imds-v1-allowed")
        primary = next(e for e in entries if e.primary)
        assert primary.control.control_id == "A.8.20"
        assert primary.status == MAPPING_UNRESOLVED


class TestMappingWorkDidNotChangeRuleBehaviour:
    """Mappings are metadata. If one changed what a rule detects, that is a bug.

    Pinned rather than re-derived: the point is to notice a change, so
    reading the value from the rule under test would defeat it.
    """

    EXPECTED_CONDITIONS = {
        "s3-bucket-public": {"field": "public", "operator": "equals", "value": True},
        "iam-user-mfa-disabled": {
            "field": "mfa_active",
            "operator": "equals",
            "value": False,
        },
        "security-group-ssh-open-to-world": {
            "field": "unrestricted_ingress_ports",
            "operator": "contains",
            "value": 22,
        },
        "kms-key-rotation-disabled": {
            "field": "rotation_enabled",
            "operator": "equals",
            "value": False,
        },
        "cloudtrail-logging-disabled": {
            "field": "is_logging",
            "operator": "equals",
            "value": False,
        },
    }

    def test_the_evaluated_condition_is_unchanged(self, real_rules) -> None:
        by_id = {str(r.id): r for r in real_rules}
        for rule_id, expected in self.EXPECTED_CONDITIONS.items():
            assert dict(by_id[rule_id].condition) == expected

    def test_severity_and_resource_type_are_unchanged(self, real_rules) -> None:
        expected = {
            "s3-bucket-public": ("s3_bucket", "critical"),
            "iam-user-mfa-disabled": ("iam_user", "high"),
            "security-group-ssh-open-to-world": ("security_group", "critical"),
            "kms-key-rotation-disabled": ("kms_key", "medium"),
            "cloudtrail-logging-disabled": ("cloudtrail", "critical"),
        }
        by_id = {str(r.id): r for r in real_rules}
        for rule_id, (resource_type, severity) in expected.items():
            rule = by_id[rule_id]
            assert rule.applies_to_resource_type == resource_type
            assert rule.severity.value == severity


class TestCoverageMovedForTheRightReason:
    """Coverage rose because provenance was recorded, not because a
    status string was flipped."""

    def test_every_framework_with_coverage_has_provenanced_entries(self, catalog) -> None:
        from domain.compliance.catalog import coverage_by_framework

        for row in coverage_by_framework(catalog):
            if row.coverage == 0.0:
                continue
            provenanced = [
                e
                for e in catalog.entries
                if e.control.framework == row.framework
                and e.control.version == row.version
                and e.status == MAPPING_VERIFIED
            ]
            assert provenanced
            assert all(e.provenance for e in provenanced)

    def test_coverage_counts_controls_not_mappings(self, catalog) -> None:
        from domain.compliance.catalog import coverage_by_framework

        for row in coverage_by_framework(catalog):
            assert row.controls_with_a_verified_mapping <= row.controls
            assert 0.0 <= row.coverage <= 100.0
