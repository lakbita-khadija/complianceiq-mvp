import type { FindingStatus } from "@/lib/api/findings";

/**
 * How the rule engine's four-valued `FindingStatus` is presented.
 *
 * This is NOT a remediation lifecycle (`open` / `in progress` /
 * `resolved`), and must never be shown as one — it is the *evaluation
 * outcome* of a control against a resource. The backend does have a
 * separate lifecycle state machine, but it is filter-only and never
 * returned per finding; see `FindingLifecycleState` in `lib/api/findings`.
 *
 * `unknown` and `indeterminate` both read as "Inconclusive" at a glance
 * — they are equally not-a-pass — but they stay distinguishable in
 * detail because they imply *different operator actions*, straight from
 * the domain model's own docstring:
 *
 * - `unknown`        → insufficient evidence ON the resource. Fix a
 *                      permission, or fix the collector.
 * - `indeterminate`  → an unresolved dependency on a neighbour that was
 *                      never enumerated. Widen the scan scope.
 *
 * Collapsing them into one indistinguishable state is precisely the
 * mistake the four-valued model exists to prevent.
 */
export interface StatusPresentation {
  /** Short label for dense contexts (table cells, filter chips). */
  label: string;
  /** The one-line meaning, for tooltips and the detail drawer. */
  meaning: string;
  /** What an operator should actually do — empty when nothing is
   * required (a passing control). */
  action: string;
  /** Tailwind classes for the badge. */
  className: string;
}

export const STATUS_PRESENTATION: Record<FindingStatus, StatusPresentation> = {
  fail: {
    label: "Failing",
    meaning: "Evidence confirms this control is violated.",
    action: "Remediate the resource to satisfy the control.",
    className: "bg-critical/10 text-critical border border-critical/20",
  },
  pass: {
    label: "Passing",
    meaning: "Evidence confirms this control is met.",
    action: "",
    className: "bg-success/10 text-success border border-success/20",
  },
  unknown: {
    label: "Inconclusive",
    meaning: "Insufficient evidence on the resource itself — the data this rule needed was not collected or not readable.",
    action: "Widen the scanner's permissions, or fix the collector.",
    className: "bg-surface-secondary text-text-secondary border border-border",
  },
  indeterminate: {
    label: "Inconclusive",
    meaning: "An unresolved dependency — this rule needed a neighbouring resource that was never enumerated.",
    action: "Widen the scan scope so the neighbouring resource is collected.",
    className: "bg-surface-secondary text-text-secondary border border-border",
  },
};

/** Both inconclusive values share a label, so the raw value is what
 * distinguishes them in a detail view. */
export function isInconclusive(status: FindingStatus): boolean {
  return status === "unknown" || status === "indeterminate";
}
