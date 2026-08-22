"""D4 — the published status vocabulary must match the implemented one.

`docs/contracts/findings.md` and `docs/integration/ai-service-integration.md`
are what the AI Service engineer builds against. Both stated the API
status was **three-valued** long after the finalization step made it
four. A consumer following the documentation would have written an
exhaustive three-branch match and hit an unhandled `unknown` in
production.

This is the same defect class as the API's hardcoded status `Literal`:
the vocabulary written down twice, once in code and once beside it,
drifting apart in silence. The `Literal` was fixed by deriving from the
enum. Prose cannot derive, so it is pinned by test instead — which is
the next best thing and considerably better than nothing.

Deliberately not asserting whole sentences: that would make every
editorial improvement a test failure and train people to edit the test.
It asserts that each status value the code can produce is *named*
somewhere in each document, and that no retired value is still being
advertised.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from domain.findings.models import FindingStatus

REPO_ROOT = Path(__file__).resolve().parents[2]

CONTRACT_DOC = REPO_ROOT / "docs" / "contracts" / "findings.md"
INTEGRATION_DOC = REPO_ROOT / "docs" / "integration" / "ai-service-integration.md"

DOCS = pytest.mark.parametrize(
    "doc", [CONTRACT_DOC, INTEGRATION_DOC], ids=lambda p: p.name
)


class TestTheDocumentedVocabularyIsComplete:
    @DOCS
    def test_every_status_the_code_can_emit_is_named(self, doc) -> None:
        text = doc.read_text(encoding="utf-8")
        missing = sorted(
            status.value for status in FindingStatus if f"`{status.value}`" not in text
        )
        assert missing == [], f"{doc.name} does not mention {missing}"

    @DOCS
    def test_the_count_is_not_stated_wrongly(self, doc) -> None:
        """The specific error that was there.

        "`status` is three-valued" was the phrase a reader would take as
        the exhaustive list. If the enum grows again, the arithmetic word
        must change with it.

        Matched narrowly, against claims about **`status`** only. Two
        other cardinalities in these documents are correct and must not
        be caught: the rule engine really is three-valued (Kleene), and
        the AI contract's external status really is two-valued. A blunt
        search for "three-valued" flags both and trains the next person
        to weaken this test.
        """

        text = doc.read_text(encoding="utf-8").lower()
        words = {2: "two", 3: "three", 4: "four", 5: "five"}
        correct = words[len(FindingStatus)]

        for word in words.values():
            if word == correct:
                continue
            for claim in (f"status` is {word}-valued", f"status is {word}-valued"):
                assert claim not in text, (
                    f"{doc.name} says the status is {word}-valued; FindingStatus has "
                    f"{len(FindingStatus)} values ({correct}-valued)"
                )

        assert f"{correct}-valued" in text

    @DOCS
    def test_no_retired_status_is_still_advertised(self, doc) -> None:
        # Guards the reverse drift: a value removed from the enum but
        # left in the docs sends a consumer looking for a branch that can
        # never fire.
        live = {status.value for status in FindingStatus}
        retired = {"skipped", "not_applicable", "error", "compliant", "non_compliant"}
        text = doc.read_text(encoding="utf-8")
        for value in sorted(retired - live):
            assert f"`{value}`" not in text, (
                f"{doc.name} advertises `{value}`, which FindingStatus cannot produce"
            )


class TestTheInconclusiveSplitIsExplained:
    """Naming both values is necessary but not sufficient.

    A consumer needs to know they mean different things and imply
    different remediation, otherwise the split is just two ways to say
    "dunno" and they will collapse them again downstream — which is the
    coercion the split exists to prevent.
    """

    @DOCS
    def test_the_cause_of_each_inconclusive_status_is_documented(self, doc) -> None:
        text = doc.read_text(encoding="utf-8").lower()
        assert "neighbour" in text or "neighbor" in text
        assert "indeterminate_resources" in text

    @DOCS
    def test_neither_is_presented_as_a_pass(self, doc) -> None:
        text = doc.read_text(encoding="utf-8").lower()
        assert "not a pass" in text or "never round up" in text

    def test_the_contract_doc_says_inconclusive_findings_do_not_reach_the_ai(self) -> None:
        # The behaviour a consumer is most likely to get wrong: absence
        # from /ai-contract is not evidence of compliance.
        text = CONTRACT_DOC.read_text(encoding="utf-8").lower()
        assert "409" in text
        assert "coverage" in text or "omitted" in text
