import type { ComponentType } from "react";

import { Card, Skeleton } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

export type KpiTone = "critical" | "success" | "warning" | "primary";

const TONE_ICON_BG: Record<KpiTone, string> = {
  critical: "bg-critical/10 text-critical",
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  primary: "bg-cyan-soft text-cyan",
};

export interface KpiCardProps {
  label: string;
  icon: ComponentType<{ className?: string }>;
  tone: KpiTone;
  state: "loading" | "value" | "preview" | "error";
  /** Real value only — never rendered when `state !== "value"`. */
  value?: string;
  ariaValueLabel?: string;
  /** Why this KPI has no real backend value yet — shown as a small,
   * visually distinct badge, per §5.B ("Preview data" badge / muted
   * treatment) rather than a fabricated number. */
  previewReason?: string;
  errorMessage?: string;
  onRetry?: () => void;
}

export function KpiCard({
  label,
  icon: Icon,
  tone,
  state,
  value,
  ariaValueLabel,
  previewReason,
  errorMessage,
  onRetry,
}: KpiCardProps) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</span>
        <span className={cn("flex size-8 items-center justify-center rounded-md", TONE_ICON_BG[tone])}>
          <Icon className="size-4" aria-hidden="true" />
        </span>
      </div>

      {state === "loading" && <Skeleton className="h-9 w-20" />}

      {state === "value" && (
        <span className="text-metric text-text" aria-label={ariaValueLabel ?? `${label}: ${value}`}>
          {value}
        </span>
      )}

      {state === "preview" && (
        <div className="flex flex-col gap-1">
          <span className="text-metric text-muted" aria-hidden="true">
            —
          </span>
          <span className="w-fit rounded-full border border-dashed border-border px-2 py-0.5 text-caption text-muted">
            {previewReason ?? "Not available"}
          </span>
        </div>
      )}

      {state === "error" && (
        <div className="flex flex-col gap-1">
          <span className="text-body-secondary">{errorMessage ?? "Unavailable"}</span>
          {onRetry && (
            <button type="button" onClick={onRetry} className="w-fit text-label text-primary hover:underline">
              Retry
            </button>
          )}
        </div>
      )}
    </Card>
  );
}
