import { cn } from "@/lib/utils/cn";

/**
 * Core's closed severity vocabulary
 * (`domain/shared/enums.py::Severity`, `FindingResource.severity`).
 * A dedicated primitive rather than forcing 4 distinct severities into
 * `Badge`'s 5 generic tones — the palette has no dedicated "medium"
 * hue, so this stays within the approved colors (critical red, warning
 * amber for both high/medium at different intensities, neutral for
 * low) rather than introducing a new one.
 */
export type Severity = "critical" | "high" | "medium" | "low";

export interface SeverityBadgeProps {
  severity: Severity;
  className?: string;
}

const SEVERITY_STYLES: Record<Severity, string> = {
  critical: "bg-critical/10 text-critical border border-critical/20",
  high: "bg-warning/15 text-warning border border-warning/25",
  medium: "bg-warning/8 text-warning border border-warning/15",
  low: "bg-surface-secondary text-text-secondary border border-border",
};

const SEVERITY_LABELS: Record<Severity, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
};

/**
 * Severity is communicated in TEXT, not color alone (§27) — the label
 * is always rendered, never a bare colored dot.
 */
export function SeverityBadge({ severity, className }: SeverityBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-caption font-semibold",
        SEVERITY_STYLES[severity],
        className,
      )}
    >
      {SEVERITY_LABELS[severity]}
    </span>
  );
}
