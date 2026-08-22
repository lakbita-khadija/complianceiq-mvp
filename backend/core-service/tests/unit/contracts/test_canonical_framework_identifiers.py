"""Phase 4 — one spelling per framework, across every layer.

The Core spelled SOC 2 as `soc2` in 21 rule files; the AI Service
contract publishes it as `soc_2`. Both were internally consistent, which
is why nothing failed: no rule makes SOC 2 its *primary* framework, and
only the primary crosses the boundary. The first rule that did would
have produced findings the AI Service rejected — a defect planted five
batches earlier and detonating on an unrelated change.

`soc_2` is canonical. It is the value with external consumers, and it
matches the convention every other identifier already follows:
`iso_27001`, `nist_csf`, `loi_05_20` — body, separator, designator.

The second half of this file guards a different failure: `nist_csf` and
`nist_800_53` are separate documents that must never be collapsed into
one another. That one is not hypothetical — SP 800-53 is a control
catalogue and CSF is an outcome taxonomy, and counting a mapping to one
as coverage of the other would be a fabricated compliance claim.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from contracts.ai_service.enums import Framework
from domain.compliance.catalog import build_catalog
from infrastructure.rules.yaml_rule_catalog import YamlRuleCatalog

REPO_ROOT = Path(__file__).resolve().parents[3]
RULES_DIR = REPO_ROOT / "rules"


@pytest.fixture(scope="module")
def real_rules():
    rules: list = []
    for directory in sorted(d for d in RULES_DIR.iterdir() if d.is_dir()):
        rules.extend(YamlRuleCatalog(directory).load())
    return tuple(rules)


@pytest.fixture(scope="module")
def catalog(real_rules):
    return build_catalog(real_rules)


class TestSoc2HasOneSpelling:
    def test_the_canonical_value_is_the_published_wire_value(self) -> None:
        assert Framework.SOC_2.value == "soc_2"

    def test_no_rule_file_uses_the_old_spelling(self) -> None:
        """Checked against the YAML text, not the loaded rules.

        A loader that happened to normalise the value would hide a file
        still carrying `soc2`, and the file is what a human edits next.
        """

        offenders = []
        pattern = re.compile(r"^\s*(?:-\s*)?framework:\s*soc2\s*$", re.MULTILINE)
        for path in sorted(RULES_DIR.rglob("*.yaml")):
            if pattern.search(path.read_text(encoding="utf-8")):
                offenders.append(str(path.relative_to(REPO_ROOT)))
        assert offenders == []

    def test_the_catalog_knows_it_under_the_canonical_id_only(self, catalog) -> None:
        ids = {f.id for f in catalog.frameworks}
        assert "soc_2" in ids
        assert "soc2" not in ids

    def test_the_canonical_id_has_a_registry_row(self, catalog) -> None:
        # A renamed id with no registry entry renders as `—` for name,
        # jurisdiction and authority — the rename would "work" while
        # quietly stripping the framework of its identity.
        soc = next(f for f in catalog.frameworks if f.id == "soc_2")
        assert soc.name == "SOC 2 Trust Services Criteria"
        assert soc.authority == "AICPA"

    def test_every_framework_id_follows_the_same_convention(self, catalog) -> None:
        """Why `soc_2` won rather than `soc2`.

        Every identifier is lowercase tokens joined by underscores, and
        a digit-bearing designator is its own token: `iso_27001`,
        `nist_csf`, `nist_800_53`, `cis_aws`, `soc_2`. `soc2` was the
        only one gluing designator to body.
        """

        token = re.compile(r"^[a-z]+(_[a-z0-9]+)*$")
        for framework in catalog.frameworks:
            assert token.match(framework.id), framework.id
            assert not re.search(r"[a-z]\d", framework.id), (
                f"{framework.id} glues a digit to a letter; use an underscore"
            )


class TestTheTwoNistDocumentsCannotBeCrossUsed:
    def test_both_exist_under_their_own_identifiers(self, catalog) -> None:
        ids = {f.id for f in catalog.frameworks}
        assert {"nist_csf", "nist_800_53"} <= ids

    def test_neither_identifier_is_a_prefix_trap(self) -> None:
        """`startswith("nist")` matches both — so nothing may use it.

        A filter written that way silently merges the two, which is the
        exact fabricated-coverage claim this pair exists to prevent.
        Asserted as a property of the strings so the trap is documented
        where someone would otherwise fall into it.
        """

        assert "nist_csf" != "nist_800_53"
        assert not "nist_csf".startswith("nist_800_53")
        assert not "nist_800_53".startswith("nist_csf")

    def test_no_control_id_is_shared_between_them(self, catalog) -> None:
        csf = {e.control.control_id for e in catalog.entries if e.control.framework == "nist_csf"}
        sp = {e.control.control_id for e in catalog.entries if e.control.framework == "nist_800_53"}
        assert csf and sp
        assert csf.isdisjoint(sp)

    def test_control_id_shapes_are_mutually_exclusive(self, catalog) -> None:
        """Structural, so a paste into the wrong framework fails.

        CSF 2.0 subcategories are `FUNC.CAT-NN`; SP 800-53 Rev. 5
        controls are `FM-N`. Neither pattern can match the other's ids,
        so a mapping filed under the wrong framework is caught by shape
        without anyone having to notice the name.
        """

        csf_shape = re.compile(r"^(GV|ID|PR|DE|RS|RC)\.[A-Z]{2}-\d{2}$")
        sp_shape = re.compile(r"^[A-Z]{2}-\d+(\(\d+\))?$")

        for entry in catalog.entries:
            if entry.control.framework == "nist_csf":
                assert csf_shape.match(entry.control.control_id), entry.control
                assert not sp_shape.match(entry.control.control_id), entry.control
            if entry.control.framework == "nist_800_53":
                assert sp_shape.match(entry.control.control_id), entry.control
                assert not csf_shape.match(entry.control.control_id), entry.control

    def test_the_coverage_report_attributes_tier_2_to_csf_alone(self, catalog) -> None:
        from application.compliance.catalog_reports import render_coverage_report

        report = render_coverage_report(catalog)
        csf_controls = {
            e.control for e in catalog.entries if e.control.framework == "nist_csf"
        }
        # The count in the Tier 2 row must come from CSF entries only. If
        # someone pointed the tier at `nist_800_53`, or summed both, the
        # number changes and this fails.
        assert f"| Tier 2 | NIST CSF | ✅ `nist_csf` | {len(csf_controls)} |" in report


class TestTheWireVocabularyAndTheCatalogAgree:
    def test_every_catalog_framework_that_can_reach_the_wire_is_spelled_the_same(
        self, catalog
    ) -> None:
        """The invariant the `soc2`/`soc_2` split violated.

        Not every catalog framework is in the AI vocabulary — `cis_aws`,
        `cis_azure` and `nist_800_53` are Core-side only, and that is
        fine. What is not fine is the same framework existing in both
        under two different spellings, because then the Core believes it
        is sending a recognized value and the boundary disagrees.
        """

        wire = {f.value for f in Framework}
        catalog_ids = {f.id for f in catalog.frameworks}

        # Spelling-insensitive comparison: strip separators and compare.
        def squash(value: str) -> str:
            return value.replace("_", "")

        wire_by_squash = {squash(v): v for v in wire}
        for framework_id in sorted(catalog_ids):
            twin = wire_by_squash.get(squash(framework_id))
            if twin is not None:
                assert twin == framework_id, (
                    f"the catalog spells it {framework_id!r} and the AI contract "
                    f"spells it {twin!r}; a rule making it primary would produce "
                    "findings the boundary rejects"
                )
