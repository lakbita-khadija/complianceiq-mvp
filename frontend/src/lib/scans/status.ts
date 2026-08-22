import type { ScanStatus } from "@/lib/api/scans";

/**
 * How `ScanStatus` is presented. Six values, not the four the reference
 * design shows — and the extra two matter.
 *
 * `partial` is the one that must never be collapsed into `completed`.
 * Straight from the domain model's docstring: a scan where EC2
 * collection succeeded but KMS was denied produced real findings, but
 * its coverage is incomplete. Showing it as "Completed" would let a
 * dashboard report "0 KMS findings" when the truth is "KMS was never
 * read" — the same no-hidden-compliance principle the rule engine's
 * multi-valued logic enforces, applied at the scan level.
 *
 * This is a SCAN status (did the assessment run?) and is unrelated to a
 * finding's status (did a control pass?). They share no vocabulary and
 * must never share a badge component.
 */
export interface ScanStatusPresentation {
  label: string;
  /** One line of meaning, for tooltips and the drawer. */
  meaning: string;
  className: string;
  /** Colour of the leading dot, matching the reference's row style. */
  dotClassName: string;
}

export const SCAN_STATUS_PRESENTATION: Record<ScanStatus, ScanStatusPresentation> = {
  completed: {
    label: "Completed",
    meaning: "The assessment ran and enumerated everything it was scoped to.",
    className: "bg-success/10 text-success border border-success/20",
    dotClassName: "bg-success",
  },
  partial: {
    label: "Partial",
    meaning:
      "The assessment ran but could not enumerate everything — typically a permission denial. Anything the unreachable service covers was NOT verified.",
    className: "bg-warning/10 text-warning border border-warning/20",
    dotClassName: "bg-warning",
  },
  running: {
    label: "Running",
    meaning: "The assessment is currently executing.",
    className: "bg-primary/10 text-primary border border-primary/20",
    dotClassName: "bg-primary",
  },
  queued: {
    label: "Queued",
    meaning: "The assessment has been accepted and is waiting to start.",
    className: "bg-surface-secondary text-text-secondary border border-border",
    dotClassName: "bg-muted",
  },
  failed: {
    label: "Failed",
    meaning: "The assessment did not complete. Its findings, if any, are not a reliable picture.",
    className: "bg-critical/10 text-critical border border-critical/20",
    dotClassName: "bg-critical",
  },
  cancelled: {
    label: "Cancelled",
    meaning: "The assessment was stopped before completing.",
    className: "bg-surface-secondary text-text-secondary border border-border",
    dotClassName: "bg-muted",
  },
};

/** Terminal states, mirroring `ScanStatus.is_terminal` in the domain. */
export function isTerminal(status: ScanStatus): boolean {
  return status !== "queued" && status !== "running";
}

/** A scan whose coverage cannot be trusted as complete. Both are real
 * backend states; neither is a success. */
export function hasIncompleteCoverage(status: ScanStatus): boolean {
  return status === "partial" || status === "failed" || status === "cancelled";
}
