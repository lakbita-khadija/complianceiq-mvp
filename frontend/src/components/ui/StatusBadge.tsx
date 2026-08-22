import type { FindingStatus } from "@/lib/api/findings";
import { STATUS_PRESENTATION } from "@/lib/findings/status";
import { cn } from "@/lib/utils/cn";

export interface StatusBadgeProps {
  status: FindingStatus;
  className?: string;
}

/**
 * The rule engine's evaluation outcome, always rendered as TEXT (never
 * colour alone). `title` carries the distinction between the two
 * inconclusive values, which share a label but not a remedy.
 */
export function StatusBadge({ status, className }: StatusBadgeProps) {
  const presentation = STATUS_PRESENTATION[status];
  return (
    <span
      title={presentation.meaning}
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-caption font-semibold",
        presentation.className,
        className,
      )}
    >
      {presentation.label}
    </span>
  );
}
