"""D3 at the persistence boundary, over the SHIPPED rules.

`tests/unit/domain/test_mapping_serialization.py` proves the model
serializes all six fields. This proves the thing that actually matters:
that the provenance recorded across five mapping batches reaches a
`rule_versions` row intact, for the real catalog rather than a fixture.

It also documents where the chain the brief describes —

    Rule → Compliance Catalog → Finding → persistence → API → AI handoff

— genuinely stops, and why that is correct rather than a gap. See
`TestWhereMappingsDeliberatelyDoNotTravel`.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from domain.compliance.catalog import build_catalog
from domain.rules.rule import MAPPING_PROPOSED, MAPPING_VERIFIED, FrameworkMapping
from infrastructure.persistence.postgres.mappers.mappers import rule_to_row
from infrastructure.rules.yaml_rule_catalog import YamlRuleCatalog

REPO_ROOT = Path(__file__).resolve().parents[3]


@pytest.fixture(scope="module")
def real_rules():
    rules: list = []
    for directory in sorted(d for d in (REPO_ROOT / "rules").iterdir() if d.is_dir()):
        rules.extend(YamlRuleCatalog(directory).load())
    return tuple(rules)


@pytest.fixture(scope="module")
def rows(real_rules):
    return {str(r.id): rule_to_row(r) for r in real_rules}


class TestProvenanceReachesTheRow:
    def test_every_verified_mapping_arrives_with_its_provenance(
        self, real_rules, rows
    ) -> None:
        """The assertion the old serializer failed for all 63 of them."""

        checked = 0
        for rule in real_rules:
            stored = {
                (m["framework"], m["control"]): m
                for m in rows[str(rule.id)]["framework_mappings"]
            }
            for mapping in rule.framework_mappings:
                if mapping.status != MAPPING_VERIFIED:
                    continue
                row = stored[(mapping.framework, mapping.control)]
                assert row["provenance"] == mapping.provenance
                assert row["version"] == mapping.version
                checked += 1
        assert checked > 50, f"only {checked} verified mappings exercised — too few to mean much"

    def test_every_proposed_mapping_arrives_with_its_rationale(
        self, real_rules, rows
    ) -> None:
        checked = 0
        for rule in real_rules:
            stored = {
                (m["framework"], m["control"]): m
                for m in rows[str(rule.id)]["framework_mappings"]
            }
            for mapping in rule.framework_mappings:
                if mapping.status != MAPPING_PROPOSED:
                    continue
                assert stored[(mapping.framework, mapping.control)]["rationale"] == mapping.rationale
                checked += 1
        assert checked > 0

    def test_a_row_rebuilds_into_the_identical_mappings(self, real_rules, rows) -> None:
        """Round trip on real data, through JSON, as JSONB would.

        Equality on the whole tuple: a serializer that preserved five
        fields out of six would pass a spot check and fail this.
        """

        for rule in real_rules:
            payloads = json.loads(json.dumps(rows[str(rule.id)]["framework_mappings"]))
            restored = tuple(FrameworkMapping.from_payload(p) for p in payloads)
            assert restored == rule.framework_mappings, str(rule.id)

    def test_the_row_keeps_the_primary_citation_too(self, real_rules, rows) -> None:
        # `framework`/`control_id` are separate columns, not part of the
        # mappings JSON. They are what a Finding cites, so a snapshot
        # missing them could not explain a historical finding at all.
        for rule in real_rules:
            row = rows[str(rule.id)]
            assert row["framework"] == rule.framework
            assert row["control_id"] == rule.control_id
            assert row["rule_version"] == rule.version


class TestWhereMappingsDeliberatelyDoNotTravel:
    """Secondary mappings stop at the catalog, and that is correct.

    They reach no `Finding`, no API response and no AI payload. Pushing
    them further would mean either widening the frozen 11-field AI
    contract — which the contract says will not happen — or denormalising
    a multi-kilobyte provenance block onto every finding row, multiplied
    by resources × scans.

    The chain is not broken, it is **by reference**: a `Finding` carries
    `rule_id`, and `rule_id` resolves to the catalog entry that carries
    the provenance. This test proves that hop actually works, which is
    the property the brief needs — reachability, not duplication.
    """

    def test_a_findings_rule_id_resolves_to_its_provenance(self, real_rules) -> None:
        catalog = build_catalog(real_rules)

        # Take a rule known to carry verified provenance, and walk the
        # path a consumer holding only a Finding would walk.
        rule_id = "s3-bucket-not-encrypted"
        entries = catalog.entries_for_rule(rule_id)
        assert entries

        verified = [e for e in entries if e.status == MAPPING_VERIFIED]
        assert verified
        assert all(e.provenance for e in verified)

    def test_the_hop_works_for_every_rule_the_catalog_knows(self, real_rules) -> None:
        catalog = build_catalog(real_rules)
        for rule in real_rules:
            assert catalog.entries_for_rule(rule.id), (
                f"{rule.id} produces findings whose rule_id resolves to nothing — "
                "the reference chain from Finding to provenance would dead-end"
            )

    def test_the_ai_contract_still_carries_exactly_eleven_fields(self) -> None:
        """Guard on the other side of the decision.

        If a future change "fixes" the chain by adding mapping data to
        the AI payload, the frozen contract breaks and the AI Service
        rejects the unknown field. Stated here so the trade-off above is
        enforced rather than merely described.
        """

        from contracts.ai_service.models import FindingContract

        import dataclasses

        assert len(dataclasses.fields(FindingContract)) == 11
        assert "framework_mappings" not in {
            f.name for f in dataclasses.fields(FindingContract)
        }
