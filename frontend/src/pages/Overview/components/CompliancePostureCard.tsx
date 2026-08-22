import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

import { Card, CardContent, CardFooter, CardHeader, CardTitle, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { ROUTES } from "@/routes/paths";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";
import type { ComplianceScoreResource } from "@/lib/api/scores";

function scoreTone(score: number | null): string {
  if (score === null) return "bg-muted";
  if (score >= 85) return "bg-success";
  if (score >= 60) return "bg-warning";
  return "bg-critical";
}

/**
 * One row per framework Core has actually scored (`GET
 * /api/v1/scores?scope=framework`) — whatever set that is. No trend
 * arrows: Core computes no period-over-period delta (§12/§13).
 */
export function CompliancePostureCard({
  frameworks,
}: {
  frameworks: AsyncSectionResult<ComplianceScoreResource[]>;
}) {
  const { state, retry } = frameworks;

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <CardTitle>Compliance Posture</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        {state.status === "loading" &&
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}

        {state.status === "success" &&
          state.data.map((framework) => {
            const label = framework.scope_value ?? "Unknown framework";
            const pct = framework.score;
            return (
              <div key={label} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-body text-text">{label}</span>
                  <span className="text-label text-text">{pct === null ? "No data" : `${Math.round(pct)}%`}</span>
                </div>
                <div
                  className="h-2 w-full overflow-hidden rounded-full bg-surface-secondary"
                  role="progressbar"
                  aria-label={`${label} compliance: ${pct === null ? "no data" : `${Math.round(pct)}%`}`}
                  aria-valuenow={pct ?? undefined}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={`h-full rounded-full ${scoreTone(pct)} transition-[width] duration-500 ease-out`}
                    style={{ width: `${pct ?? 0}%` }}
                  />
                </div>
              </div>
            );
          })}

        {(state.status === "empty" || state.status === "unavailable") && (
          <EmptyState
            title="No compliance data available"
            description="Run your first cloud scan to begin building compliance posture."
          />
        )}

        {state.status === "error" && (
          <ErrorState
            title="Compliance data unavailable"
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
          <Link
            to={ROUTES.compliance}
            className="flex items-center gap-1 text-label text-primary hover:underline"
          >
            View all frameworks
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </CardFooter>
      )}
    </Card>
  );
}
