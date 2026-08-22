"""Widen the finding status check constraint to admit ``unknown``.

The finalization step split the single inconclusive finding status into
two, because the two causes need different fixes:

* ``unknown`` — the evidence the rule needed was missing *on the
  resource itself*. Fix: a permission, or the collector.
* ``indeterminate`` — the rule traversed a relationship and the
  neighbour it needed was never enumerated. Fix: widen the scan scope.

Only the constraint changes. **No existing row is rewritten**, and that
is deliberate: every row already persisted was produced before the
split, when the engine could not distinguish the two causes. Rewriting
them would require re-deriving a cause from data the row does not carry
— an invention. They keep the status they were written with, which is
still true (they were inconclusive), just less specific than a row
written after this migration.

Downgrade is lossy by nature, and it says so rather than failing: rows
holding ``unknown`` are folded back to ``indeterminate``, which is the
value that meant "inconclusive, cause unspecified" before the split. It
is the only mapping that preserves the compliance-relevant meaning — an
inconclusive check must never downgrade into ``pass``.
"""

from __future__ import annotations

from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

_CONSTRAINT = "ck_findings_status"
# The table is `finding_snapshots`; the constraint is named
# `ck_findings_status`. That mismatch predates this migration — the
# constraint names read "findings" while the table records one snapshot
# per scan. Both are used verbatim rather than "corrected", because
# renaming a live constraint is a separate, riskier change.
_TABLE = "finding_snapshots"

_AFTER = "status IN ('fail', 'pass', 'unknown', 'indeterminate')"
_BEFORE = "status IN ('fail', 'pass', 'indeterminate')"


def upgrade() -> None:
    op.drop_constraint(_CONSTRAINT, _TABLE, type_="check")
    op.create_check_constraint(_CONSTRAINT, _TABLE, _AFTER)


def downgrade() -> None:
    # Fold before narrowing, or the constraint would reject rows that
    # are already in the table.
    op.execute("UPDATE finding_snapshots SET status = 'indeterminate' WHERE status = 'unknown'")
    op.drop_constraint(_CONSTRAINT, _TABLE, type_="check")
    op.create_check_constraint(_CONSTRAINT, _TABLE, _BEFORE)
