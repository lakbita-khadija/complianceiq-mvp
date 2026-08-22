import { BarChart3, Clock, Cloud, Timer } from "lucide-react";
import type { ComponentType } from "react";

import { Card, Skeleton } from "@/components/ui";
import type { ScanResource } from "@/lib/api/scans";
import { formatDuration, formatWhen } from "@/lib/utils/humanize";
import { describeScope } from "@/lib/scans/scope";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";
import type { ScansSummary } from "@/pages/Scans/hooks/useScansSummary";

/**
 * The contextual strip: last scan, duration, scope, result.
 *
 * Every value is a real `ScanResource` field. `duration_seconds` is
 * nullable (a running scan has none) and renders `—`; `finding_count`
 * is a real integer, so "N findings" is a count, never an estimate.
 */
export function LastScanStrip({ summary }: { summary: AsyncSectionResult<ScansSummary> }) {
  const { state } = summary;

  if (state.status === "loading") {
    return (
      <Card className="grid grid-cols-2 gap-4 p-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </Card>
    );
  }

  if (state.status !== "success" || !state.data.lastScan) return null;

  const scan: ScanResource = state.data.lastScan;
  const duration = formatDuration(scan.duration_seconds);

  return (
    <Card className="grid grid-cols-2 gap-4 p-4 lg:grid-cols-4">
      <Item icon={Clock} label="Last scan" value={formatWhen(scan.started_at)} />
      <Item icon={Timer} label="Duration" value={duration ?? "—"} />
      <Item icon={Cloud} label="Scope" value={describeScope(scan)} />
      <Item
        icon={BarChart3}
        label="Result"
        value={`${scan.finding_count} ${scan.finding_count === 1 ? "finding" : "findings"}`}
      />
    </Card>
  );
}

function Item({
  icon: Icon,
  label,
  value,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-text-secondary">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-caption">{label}</p>
        <p className="truncate text-body font-medium text-text">{value}</p>
      </div>
    </div>
  );
}
