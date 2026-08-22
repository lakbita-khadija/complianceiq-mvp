import { CheckCircle2, LayoutList, Loader2, XCircle } from "lucide-react";

import { Card, Skeleton, Tooltip } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";
import type { ScansSummary } from "@/pages/Scans/hooks/useScansSummary";

const CARDS = [
  { key: "total", label: "Total scans", caption: "All assessments", icon: LayoutList, tone: "bg-cyan-soft text-cyan" },
  { key: "running", label: "Running", caption: "Currently scanning", icon: Loader2, tone: "bg-primary/10 text-primary" },
  { key: "completed", label: "Completed", caption: "Successfully completed", icon: CheckCircle2, tone: "bg-success/10 text-success" },
  { key: "failed", label: "Failed", caption: "Require investigation", icon: XCircle, tone: "bg-critical/10 text-critical" },
] as const;

/**
 * Four counts, every one derived from real rows — and labelled for what
 * it actually is.
 *
 * Core exposes no aggregate scan endpoint and the list route returns no
 * `total`, so these are counts over the most recent window the API will
 * return (100 max). When more scans exist beyond it the numbers are a
 * floor, and the strip says so with a `+` and an explanatory tooltip
 * rather than presenting a window count as a grand total.
 */
export function ScansSummaryStrip({ summary }: { summary: AsyncSectionResult<ScansSummary> }) {
  const { state } = summary;

  if (state.status === "loading") {
    return (
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {CARDS.map((c) => (
          <Card key={c.key} className="p-4">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="mt-3 h-9 w-14" />
          </Card>
        ))}
      </div>
    );
  }

  // Nothing to count, nothing reachable, or the request failed: the
  // table below carries the explanation, so the strip stays out of the
  // way rather than showing four zeros that look like real counts.
  if (state.status !== "success") return null;

  const data = state.data;

  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      {CARDS.map((card) => {
        const Icon = card.icon;
        const value = data[card.key];
        return (
          <Card key={card.key} className="flex items-center gap-3.5 p-4">
            <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-lg", card.tone)}>
              <Icon className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">{card.label}</p>
              <p className="text-metric text-text" aria-label={`${card.label}: ${value}${data.truncated ? " or more" : ""}`}>
                {String(value).padStart(2, "0")}
                {data.truncated && (
                  <Tooltip content={`At least — counted over the ${data.windowSize} most recent scans`}>
                    <span className="ml-0.5 align-super text-body text-muted">+</span>
                  </Tooltip>
                )}
              </p>
              <p className="text-caption">{card.caption}</p>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
