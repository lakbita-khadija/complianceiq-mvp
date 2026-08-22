import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

import { Card, ScanStatusBadge, Tooltip } from "@/components/ui";
import type { ScanResource } from "@/lib/api/scans";
import { describeScope } from "@/lib/scans/scope";
import { formatDuration } from "@/lib/utils/humanize";

/**
 * The running-scan panel.
 *
 * The reference design shows a completion percentage (78%), a current
 * execution stage ("Evaluating security controls"), and counts with
 * denominators ("142 of 248", "86 of 153"). **None of those exist in
 * the backend.** `ScanResource` has no progress field, no stage field,
 * no controls-evaluated field, and no denominator for `resource_count`.
 * Rendering them would be inventing telemetry.
 *
 * What is real and shown instead:
 *  - the scan's status, key and scope
 *  - `resource_count` / `finding_count` — genuine running totals, so
 *    they are labelled "so far", not "of N"
 *  - elapsed time, derived from the real `started_at` against the
 *    client clock, which is a computation over a real value rather than
 *    a fabricated one
 *
 * The bar is deliberately **indeterminate**: it communicates "running,
 * completion unknown" and never implies a percentage.
 */
export function ActiveScanPanel({ scan }: { scan: ScanResource }) {
  // Only the clock is state; elapsed is derived during render. That way
  // a change of `started_at` is reflected immediately without an effect
  // writing state, and the interval owns exactly one concern: ticking.
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const elapsed = Math.max(0, (now - new Date(scan.started_at).getTime()) / 1000);

  return (
    <Card className="border-primary/25 bg-primary/[0.03] p-5">
      <div className="flex flex-wrap items-start gap-x-8 gap-y-5">
        <div className="flex min-w-0 items-start gap-3.5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Loader2 className="size-5 motion-safe:animate-spin" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">Scan in progress</p>
            <p className="truncate text-card-title text-text">{scan.scan_key}</p>
            <div className="mt-1.5 flex items-center gap-2">
              <span className="text-caption">{describeScope(scan)}</span>
              <ScanStatusBadge status={scan.status} />
            </div>
          </div>
        </div>

        <div className="min-w-[200px] flex-1">
          <div className="flex items-center justify-between">
            <span className="text-caption">Progress</span>
            <Tooltip content="No completion percentage or stage is reported by the scan service">
              <span className="text-caption text-muted">Not reported</span>
            </Tooltip>
          </div>
          <div
            role="progressbar"
            aria-label="Scan in progress, completion percentage not reported by the service"
            className="mt-2 h-2 w-full overflow-hidden rounded-full bg-primary/10"
          >
            <div className="h-full w-1/3 rounded-full bg-primary/70 motion-safe:animate-[indeterminate_1.8s_ease-in-out_infinite]" />
          </div>
        </div>

        <Metric label="Resources collected" value={String(scan.resource_count)} hint="so far" />
        <Metric label="Findings raised" value={String(scan.finding_count)} hint="so far" />
        <Metric label="Elapsed" value={formatDuration(elapsed) ?? "—"} />
      </div>
    </Card>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <p className="text-caption">{label}</p>
      <p className="text-section-title text-text">{value}</p>
      {hint && <p className="text-caption text-muted">{hint}</p>}
    </div>
  );
}

