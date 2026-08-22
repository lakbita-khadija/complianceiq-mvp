import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-3 rounded-lg border border-dashed border-border p-10 text-center",
        className,
      )}
    >
      {icon && (
        <div className="flex size-11 items-center justify-center rounded-full bg-surface-secondary text-text-secondary">
          {icon}
        </div>
      )}
      <div className="flex flex-col gap-1">
        <p className="text-card-title text-text">{title}</p>
        {description && <p className="text-body-secondary max-w-sm">{description}</p>}
      </div>
      {action}
    </div>
  );
}
