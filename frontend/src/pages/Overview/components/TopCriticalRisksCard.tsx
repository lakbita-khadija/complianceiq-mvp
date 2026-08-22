import { AlertTriangle, ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

import { Card, CardContent, CardFooter, CardHeader, CardTitle, EmptyState, ErrorState, SeverityBadge, Skeleton } from "@/components/ui";
import type { FindingResource } from "@/lib/api/findings";
import { humanizeRuleId } from "@/lib/utils/humanize";
import { ROUTES } from "@/routes/paths";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";

/**
 * `FindingResource` has no `title` or `cloud_provider` field (verified
 * against `presentation/schemas.py` — see the Phase 2 report). The
 * "finding" text is `rule_id` humanized, a real identifier reformatted
 * for readability, never new descriptive text; "Cloud" is omitted
 * rather than guessed from `account_id`'s format, which would be an
 * inference the backend never actually asserts.
 */
export function TopCriticalRisksCard({ risks }: { risks: AsyncSectionResult<FindingResource[]> }) {
  const { state, retry } = risks;

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <CardTitle>Top Critical Risks</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        {state.status === "loading" &&
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}

        {state.status === "success" &&
          state.data.map((finding) => (
            <div key={finding.id} className="flex items-start gap-3">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-critical/10 text-critical">
                <AlertTriangle className="size-3.5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-body text-text">{humanizeRuleId(finding.rule_id)}</p>
                <p className="truncate text-caption">{finding.resource_id}</p>
              </div>
              <SeverityBadge severity={finding.severity} className="shrink-0" />
            </div>
          ))}

        {(state.status === "empty" || state.status === "unavailable") && (
          <EmptyState title="No critical risks" description="No open critical or high-severity findings right now." />
        )}

        {state.status === "error" && (
          <ErrorState
            title="Risk data unavailable"
            description={state.message}
            action={
              <button type="button" onClick={retry} className="text-label text-primary hover:underline">
                Retry
              </button>
            }
          />
        )}
      </CardContent>
      {state.status === "success" && (
        <CardFooter className="justify-start">
          <Link to={ROUTES.findings} className="flex items-center gap-1 text-label text-primary hover:underline">
            View all critical risks
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </CardFooter>
      )}
    </Card>
  );
}
