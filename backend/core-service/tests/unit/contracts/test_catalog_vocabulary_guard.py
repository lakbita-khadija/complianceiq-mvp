"""The rule catalog may not use a word the AI boundary cannot carry.

This file exists because of a defect that was invisible for five phases:
two rules were authored with `domain` values (`identity`, `resilience`)
outside `contracts.ai_service.enums.RiskDomain`. Translation failed, and
the `/findings/ai-contract` list route swallowed the failure with a bare
`continue`. The result was a high-severity subscription-wide privilege
finding arriving at the AI Service as *absent* — which that service
cannot distinguish from "no such risk exists".

Nothing failed. No test caught it, because every test used hand-built
findings with in-vocabulary values, and the one place the real catalog
met the real boundary was the swallowed exception.

So the guard is placed at the *source*: a rule whose vocabulary the
boundary cannot carry now fails here, at authoring time, rather than
silently at serving time. This is deliberately stricter than "the code
handles it gracefully" — graceful handling is what hid the bug.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from contracts.ai_service.enums import Framework, RiskDomain
from infrastructure.rules.yaml_rule_catalog import YamlRuleCatalog

REPO_ROOT = Path(__file__).resolve().parents[3]


@pytest.fixture(scope="module")
def real_rules():
    rules: list = []
    for directory in sorted(d for d in (REPO_ROOT / "rules").iterdir() if d.is_dir()):
        rules.extend(YamlRuleCatalog(directory).load())
    return tuple(rules)


class TestEveryShippedRuleCanCrossTheAiBoundary:
    def test_every_rule_domain_is_in_the_contract_vocabulary(self, real_rules) -> None:
        allowed = {d.value for d in RiskDomain}
        offenders = sorted(
            f"{rule.id} (domain={rule.domain!r})"
            for rule in real_rules
            if rule.domain not in allowed
        )
        assert offenders == [], (
            "these rules produce findings that cannot cross the AI Service "
            f"boundary; RiskDomain accepts {sorted(allowed)}"
        )

    def test_every_rule_framework_is_in_the_contract_vocabulary(self, real_rules) -> None:
        allowed = {f.value for f in Framework}
        offenders = sorted(
            f"{rule.id} (framework={rule.framework!r})"
            for rule in real_rules
            if rule.framework not in allowed
        )
        assert offenders == [], (
            "these rules produce findings that cannot cross the AI Service "
            f"boundary; Framework accepts {sorted(allowed)}"
        )

    def test_the_two_previously_lost_rules_are_specifically_covered(
        self, real_rules
    ) -> None:
        """Named, because a general assertion would pass again if someone
        re-tagged them and the enum happened to grow at the same time.

        These are the two rules the traceability audit found silently
        disappearing. Pinning them by name documents which defect this
        file was written for.
        """

        by_id = {str(r.id): r for r in real_rules}
        privileged = by_id["azure-privileged-role-assigned-at-subscription-scope"]
        backups = by_id["rds-automated-backups-disabled"]

        assert privileged.domain in {d.value for d in RiskDomain}
        assert backups.domain in {d.value for d in RiskDomain}
        # The values chosen, pinned so a silent re-tag is visible in a diff.
        assert privileged.domain == "iam"
        assert backups.domain == "storage"

    def test_the_catalog_uses_no_domain_only_one_rule_holds(self, real_rules) -> None:
        """A domain with exactly one rule is the shape the defect had.

        Both lost rules were the sole user of their `domain` value, which
        is what let the mistake survive review: nothing else contradicted
        it. This is a heuristic, not an invariant — a genuinely new
        category has to start somewhere — so it asserts the *current*
        catalog rather than a rule for all time. If it fails, check that
        the new value is in `RiskDomain` before widening this list.
        """

        from collections import Counter

        counts = Counter(rule.domain for rule in real_rules)
        singletons = sorted(d for d, n in counts.items() if n == 1)
        assert singletons == [], (
            "a domain used by exactly one rule is how `identity` and "
            "`resilience` slipped in; confirm it is in RiskDomain first"
        )
