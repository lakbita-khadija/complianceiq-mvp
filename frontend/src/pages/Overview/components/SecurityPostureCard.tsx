import { Info } from "lucide-react";

import { Card, RadialGauge, Skeleton, Tooltip } from "@/components/ui";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";
import type { SeverityBreakdown } from "@/pages/Overview/hooks/useSeverityBreakdown";

const SEVERITY_ROWS: { key: keyof Omit<SeverityBreakdown, "totalFindings">; label: string; dot: string }[] = [
  { key: "critical", label: "Critical", dot: "bg-critical" },
  { key: "high", label: "High", dot: "bg-warning" },
  { key: "medium", label: "Medium", dot: "bg-warning/60" },
  { key: "low", label: "Low", dot: "bg-success" },
];

/**
 * The hero. Two different data sources inside one card, and they are
 * NOT the same thing: the severity counts below are real (§25 shares
 * `useSeverityBreakdown` with the KPI strip); the 92/100 ring itself
 * has no backend equivalent — Core exposes compliance scores and raw
 * finding counts, never a unified "security posture" score, and §6
 * forbids inventing that formula in the frontend. The ring renders
 * empty/dashed rather than a fabricated number.
 */
export function SecurityPostureCard({ severity }: { severity: AsyncSectionResult<SeverityBreakdown> }) {
  const { state } = severity;

  return (
    <Card className="flex flex-col p-5">
      <div className="mb-4 flex items-center gap-1.5">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted">Security Posture</span>
        <Tooltip content="Core does not currently compute a unified security posture score — only compliance scores and finding counts.">
          <Info className="size-3.5 text-muted" aria-hidden="true" />
        </Tooltip>
      </div>

      <div className="flex flex-1 items-center gap-6">
        <RadialGauge value={null} size={140} strokeWidth={12}>
          <div className="flex flex-col items-center">
            <span className="text-2xl font-bold text-muted" aria-hidden="true">
              —
            </span>
            <span className="text-caption">Not available</span>
          </div>
        </RadialGauge>

        <div className="flex flex-1 flex-col gap-2">
          {state.status === "loading" && (
            <>
              {SEVERITY_ROWS.map((row) => (
                <Skeleton key={row.key} className="h-5 w-full" />
              ))}
            </>
          )}

          {state.status === "success" &&
            SEVERITY_ROWS.map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-body-secondary">
                  <span className={`size-2 rounded-full ${row.dot}`} aria-hidden="true" />
                  {row.label}
                </span>
                <span
                  className="text-body font-semibold text-text"
                  aria-label={`${row.label}: ${state.data[row.key]} findings`}
                >
                  {state.data[row.key]}
                </span>
              </div>
            ))}

          {(state.status === "empty" || state.status === "unavailable") && (
            <p className="text-body-secondary">No findings yet — run your first cloud scan to begin.</p>
          )}

          {state.status === "error" && (
            <div className="flex items-center justify-between gap-2">
              <p className="text-body-secondary">Severity data unavailable.</p>
              <button type="button" onClick={severity.retry} className="text-label text-primary hover:underline">
                Retry
              </button>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
