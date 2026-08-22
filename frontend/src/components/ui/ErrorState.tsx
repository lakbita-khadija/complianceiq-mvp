import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

export interface ErrorStateProps {
  title?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

/**
 * Distinct from `EmptyState`: this communicates "something failed", not
 * "there is nothing here yet", so it carries the critical-tone icon and
 * `role="alert"` for assistive tech.
 */
export function ErrorState({
  title = "Something went wrong",
  description = "Please try again.",
  action,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center gap-3 rounded-lg border border-border bg-surface p-10 text-center",
        className,
      )}
    >
      <div className="flex size-11 items-center justify-center rounded-full bg-critical/10 text-critical">
        <AlertTriangle className="size-5" aria-hidden="true" />
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-card-title text-text">{title}</p>
        <p className="text-body-secondary max-w-sm">{description}</p>
      </div>
      {action}
    </div>
  );
}
