import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

import { Card, CardFooter, CardHeader, CardTitle, EmptyState, ErrorState, SeverityBadge, Skeleton } from "@/components/ui";
import type { FindingResource } from "@/lib/api/findings";
import { humanizeRuleId } from "@/lib/utils/humanize";
import { ROUTES } from "@/routes/paths";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";

const COLUMNS = ["Finding", "Severity", "Resource", "Cloud", "First Seen", "Status"];

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const hours = Math.floor(ms / 3_600_000);
  if (hours < 1) return "Just now";
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/**
 * "Status" here is the rule engine's evaluation outcome (`fail` — every
 * row in this table is filtered to `status=fail`), not a remediation
 * lifecycle. Core has no `open`/`resolved`/`investigating` tracking on
 * a finding at all (verified against `FindingResource` — no such field
 * exists), so this column cannot show what the reference's "Open"
 * badges imply. Shown as-is rather than invented — see the Phase 2
 * report. "Cloud" is likewise omitted per-row: it isn't a field on
 * `FindingResource`, and resolving it would require the scans endpoint,
 * which is unavailable in this backend build.
 */
export function RecentCriticalFindingsTable({
  findings,
}: {
  findings: AsyncSectionResult<FindingResource[]>;
}) {
  const { state, retry } = findings;

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <CardTitle>Recent Critical Findings</CardTitle>
      </CardHeader>

      {state.status === "loading" && (
        <div className="flex flex-col gap-2 p-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      )}

      {(state.status === "empty" || state.status === "unavailable") && (
        <div className="p-4">
          <EmptyState title="No security findings yet" description="Run your first cloud scan to see findings here." />
        </div>
      )}

      {state.status === "error" && (
        <div className="p-4">
          <ErrorState
            title="Findings unavailable"
            description={state.message}
            action={
              <button type="button" onClick={retry} className="text-label text-primary hover:underline">
                Retry
              </button>
            }
          />
        </div>
      )}

      {state.status === "success" && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left">
            <caption className="sr-only">Recent critical and high-severity findings</caption>
            <thead>
              <tr className="border-b border-border">
                {COLUMNS.map((col) => (
                  <th key={col} scope="col" className="px-4 py-2.5 text-caption font-semibold">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {state.data.map((finding) => (
                <tr key={finding.id} className="border-b border-border last:border-0 hover:bg-surface-secondary/60">
                  <td className="px-4 py-3 text-body text-text">{humanizeRuleId(finding.rule_id)}</td>
                  <td className="px-4 py-3">
                    <SeverityBadge severity={finding.severity} />
                  </td>
                  <td className="px-4 py-3 text-body-secondary">{finding.resource_id}</td>
                  <td className="px-4 py-3 text-caption">—</td>
                  <td className="px-4 py-3 text-body-secondary">{timeAgo(finding.detected_at)}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-critical/10 px-2.5 py-0.5 text-caption font-semibold text-critical">
                      Fail
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {state.status === "success" && (
        <CardFooter className="justify-start border-t-0">
          <Link to={ROUTES.findings} className="flex items-center gap-1 text-label text-primary hover:underline">
            View all findings
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </CardFooter>
      )}
    </Card>
  );
}
