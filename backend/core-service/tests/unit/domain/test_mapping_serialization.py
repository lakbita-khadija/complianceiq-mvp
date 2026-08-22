"""D3 — a `verified` mapping must not lose its evidence in transit.

`FrameworkMapping` carries six fields. The persistence mapper serialized
**three**, hand-written:

    {"framework": m.framework, "control": m.control, "status": m.status}

so `version`, `provenance` and `rationale` were dropped on the way to
storage. That is not a partial save: those three fields *are* the
evidentiary basis of a `verified` mapping. What survived was the claim
"this rule satisfies CIS 3.1, verified" with nothing behind it — an
unfalsifiable assertion, which is precisely what the provenance field
was added to prevent.

Nothing failed, because nothing writes `rule_versions` yet. It was a
loaded gun rather than a wound, and it is the same defect shape as the
API's hardcoded status `Literal`: a field list maintained by hand beside
the model it claims to mirror.

The fix is structural, not a longer dict. Serialization moved onto the
model (`to_payload`/`from_payload`), derived from one tuple of field
names, so a seventh field cannot be added and silently not stored.
"""

from __future__ import annotations

import json

import pytest

from domain.rules.rule import (
    MAPPING_PROPOSED,
    MAPPING_UNRESOLVED,
    MAPPING_VERIFIED,
    FrameworkMapping,
)
from domain.shared.errors import InvalidRule

PROVENANCE = (
    "CIS AWS Foundations Benchmark v1.5.0, Section 2.1.1 (Ensure all S3 "
    "buckets employ encryption-at-rest) — technically reviewed."
)


def verified(**kw) -> FrameworkMapping:
    return FrameworkMapping(
        framework="cis_aws",
        control="2.1.1",
        status=MAPPING_VERIFIED,
        version="1.5.0",
        provenance=PROVENANCE,
        **kw,
    )


class TestEveryFieldSurvives:
    def test_the_payload_carries_all_six_fields(self) -> None:
        payload = verified().to_payload()
        assert set(payload) == {
            "framework",
            "control",
            "status",
            "version",
            "provenance",
            "rationale",
        }

    def test_the_three_dropped_fields_are_present_and_populated(self) -> None:
        """Named individually, because these are the three that were lost.

        A test asserting only `len(payload) == 6` would pass on a
        serializer that stored six wrong keys.
        """

        payload = FrameworkMapping(
            framework="nist_csf",
            control="PR.DS-01",
            status=MAPPING_PROPOSED,
            version="2.0",
            rationale="one step removed from the outcome",
        ).to_payload()
        assert payload["version"] == "2.0"
        assert payload["rationale"] == "one step removed from the outcome"
        assert payload["provenance"] is None

    def test_the_round_trip_is_lossless(self) -> None:
        original = verified()
        assert FrameworkMapping.from_payload(original.to_payload()) == original

    def test_the_round_trip_survives_json(self) -> None:
        # The column is JSONB; a payload that only round-trips in memory
        # would still lose data at the database boundary.
        original = verified()
        restored = FrameworkMapping.from_payload(json.loads(json.dumps(original.to_payload())))
        assert restored == original
        assert restored.provenance == PROVENANCE

    def test_a_proposed_mappings_rationale_survives(self) -> None:
        original = FrameworkMapping(
            framework="nist_csf",
            control="PR.DS-11",
            status=MAPPING_PROPOSED,
            version="2.0",
            rationale="a retention window is not a backup",
        )
        assert FrameworkMapping.from_payload(original.to_payload()) == original

    def test_the_field_list_is_derived_not_restated(self) -> None:
        """The structural guard.

        `to_payload` reads `PAYLOAD_FIELDS`; the dataclass fields must
        match it exactly. If someone adds a seventh field to the model
        without adding it here, this fails — instead of the field being
        silently unstored, which is exactly how the first three went
        missing.
        """

        import dataclasses

        declared = {f.name for f in dataclasses.fields(FrameworkMapping)}
        assert declared == set(FrameworkMapping.PAYLOAD_FIELDS)


class TestTheRoundTripCannotDowngradeEvidence:
    def test_a_verified_mapping_stripped_of_provenance_raises_on_read(self) -> None:
        """The property that makes silent loss impossible now.

        If a stored row claims `verified` with no provenance, rebuilding
        it fails loudly rather than producing a mapping whose claim has
        no basis. Loud beats plausible.
        """

        payload = verified().to_payload()
        payload["provenance"] = None
        with pytest.raises(InvalidRule, match="without provenance"):
            FrameworkMapping.from_payload(payload)

    def test_a_legacy_three_field_row_reads_back_honestly(self) -> None:
        """Rows written by the old serializer.

        They carry only the three fields it stored. The missing evidence
        reads as `None` — never invented, never defaulted to something
        that would look like a record.
        """

        legacy = {"framework": "cis_aws", "control": "2.1.1", "status": MAPPING_UNRESOLVED}
        restored = FrameworkMapping.from_payload(legacy)
        assert restored.version is None
        assert restored.provenance is None
        assert restored.rationale is None

    def test_an_unknown_key_is_rejected_rather_than_ignored(self) -> None:
        payload = verified().to_payload()
        payload["provenence"] = "typo"  # codespell:ignore
        with pytest.raises(InvalidRule, match="unknown"):
            FrameworkMapping.from_payload(payload)
