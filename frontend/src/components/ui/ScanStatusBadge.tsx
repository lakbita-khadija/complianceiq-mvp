import type { ScanStatus } from "@/lib/api/scans";
import { SCAN_STATUS_PRESENTATION } from "@/lib/scans/status";
import { cn } from "@/lib/utils/cn";

export interface ScanStatusBadgeProps {
  status: ScanStatus;
  /** Renders the reference's leading status dot. */
  withDot?: boolean;
  className?: string;
}

/**
 * A scan's execution state. Separate from `StatusBadge` (a finding's
 * evaluation outcome) on purpose: the two vocabularies are unrelated
 * and sharing a component is how they eventually get confused.
 *
 * Always rendered as TEXT, never colour alone.
 */
export function ScanStatusBadge({ status, withDot = true, className }: ScanStatusBadgeProps) {
  const presentation = SCAN_STATUS_PRESENTATION[status];
  return (
    <span
      title={presentation.meaning}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-caption font-semibold",
        presentation.className,
        className,
      )}
    >
      {withDot && <span className={cn("size-1.5 shrink-0 rounded-full", presentation.dotClassName)} aria-hidden="true" />}
      {presentation.label}
    </span>
  );
}
