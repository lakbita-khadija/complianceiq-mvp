import { Card, Skeleton, Tooltip } from "@/components/ui";
import type { ComplianceScoreResource } from "@/lib/api/scores";
import { cn } from "@/lib/utils/cn";

/**
 * Check-level status distribution, straight from the score's real
 * `counts` object (`passed` / `failed` / `indeterminate`).
 *
 * Three buckets, not the reference's four. There is deliberately no
 * "Not evaluated" bucket: knowing how many of a framework's controls
 * were never assessed would require the compliance catalog as a
 * denominator, and the catalog is not exposed by any endpoint. Showing
 * a fourth bucket would mean inventing that denominator.
 *
 * These count CHECKS (rule evaluations), which is what the backend
 * aggregates. The table below counts CONTROLS. The two are different
 * units and the card says so rather than letting the numbers look like
 * they should reconcile.
 */
const BUCKETS = [
  { key: "passed", label: "Compliant", bar: "bg-success", dot: "bg-success" },
  { key: "failed", label: "Non-compliant", bar: "bg-critical", dot: "bg-critical" },
  { key: "indeterminate", label: "Inconclusive", bar: "bg-muted", dot: "bg-muted" },
] as const;

export function StatusDistribution({
  score,
  loading,
}: {
  score: ComplianceScoreResource | null;
  loading: boolean;
}) {
  if (loading) {
    return (
      <Card className="p-5">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="mt-4 h-3 w-full" />
        <Skeleton className="mt-4 h-4 w-2/3" />
      </Card>
    );
  }

  const counts = score?.counts;
  const total = counts ? counts.passed + counts.failed + counts.indeterminate : 0;

  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-center gap-1.5">
        <h2 className="text-card-title text-text">Check Status Breakdown</h2>
        <Tooltip content="Counts individual rule evaluations, not controls">
          <span className="text-caption text-muted">(checks)</span>
        </Tooltip>
      </div>

      {total === 0 ? (
        <p className="text-body-secondary mt-4">No evaluated checks for this framework yet.</p>
      ) : (
        <>
          <div className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-surface-secondary">
            {BUCKETS.map((b) => {
              const value = counts![b.key];
              if (value === 0) return null;
              return (
                <div
                  key={b.key}
                  className={cn("h-full", b.bar)}
                  style={{ width: `${(value / total) * 100}%` }}
                  title={`${b.label}: ${value}`}
                />
              );
            })}
          </div>

          <ul className="mt-4 flex flex-wrap gap-x-8 gap-y-2">
            {BUCKETS.map((b) => {
              const value = counts![b.key];
              const pct = total === 0 ? 0 : (value / total) * 100;
              return (
                <li key={b.key} className="flex items-center gap-2">
                  <span className={cn("size-2 rounded-full", b.dot)} aria-hidden="true" />
                  <span className="text-body-secondary">{b.label}</span>
                  <span className="text-body font-semibold text-text">
                    {value}{" "}
                    <span className="text-caption font-normal">({pct.toFixed(1)}%)</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Card>
  );
}
