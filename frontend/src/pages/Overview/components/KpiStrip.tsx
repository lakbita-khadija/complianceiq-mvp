import { AlertTriangle, Cloud, ShieldCheck, Target } from "lucide-react";

import type { ComplianceScoreResource } from "@/lib/api/scores";
import { KpiCard } from "@/components/ui/KpiCard";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";
import type { SeverityBreakdown } from "@/pages/Overview/hooks/useSeverityBreakdown";

export interface KpiStripProps {
  severity: AsyncSectionResult<SeverityBreakdown>;
  complianceScore: AsyncSectionResult<ComplianceScoreResource | null>;
}

/**
 * Four KPI slots, matching the reference's composition. Two are real
 * (Critical Findings, Compliance Score); two have no backend
 * equivalent at all and are rendered as honest previews rather than
 * invented — see the Phase 2 report for exactly why:
 *
 * - "High Risk Assets" would need a distinct-resource count across
 *   every page of critical/high findings; Core has no such aggregate
 *   endpoint, and paginating client-side to compute one accurately
 *   isn't practical for a dashboard KPI.
 * - "Cloud Coverage" has no backend concept — compliance `coverage`
 *   measures check coverage, not cloud/account/region scan coverage,
 *   and reusing it under this label would misrepresent it.
 *
 * No trend arrows or sparklines anywhere here: Core computes no
 * period-over-period deltas, and none are invented (§12).
 */
export function KpiStrip({ severity, complianceScore }: KpiStripProps) {
  const critical = criticalFindingsKpi(severity);
  const score = complianceScoreKpi(complianceScore);

  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      <KpiCard
        label="Critical Findings"
        icon={AlertTriangle}
        tone="critical"
        state={critical.state}
        value={critical.value}
        ariaValueLabel={critical.value ? `Critical findings: ${critical.value}` : undefined}
        previewReason={critical.previewReason}
        errorMessage="Findings unavailable"
        onRetry={severity.retry}
      />
      <KpiCard
        label="Compliance Score"
        icon={ShieldCheck}
        tone="success"
        state={score.state}
        value={score.value}
        ariaValueLabel={score.value ? `Compliance score: ${score.value}` : undefined}
        previewReason={score.previewReason}
        errorMessage="Score unavailable"
        onRetry={complianceScore.retry}
      />
      <KpiCard
        label="High Risk Assets"
        icon={Target}
        tone="warning"
        state="preview"
        previewReason="No aggregate endpoint"
      />
      <KpiCard
        label="Cloud Coverage"
        icon={Cloud}
        tone="primary"
        state="preview"
        previewReason="Not a backend metric"
      />
    </div>
  );
}

interface KpiDisplay {
  state: "loading" | "value" | "preview" | "error";
  value?: string;
  previewReason?: string;
}

/** `0` is a real, honest answer here: "empty" for this section means
 * the tenant has zero findings of any kind, so zero critical findings
 * is simply true — not a fabricated placeholder. */
function criticalFindingsKpi(section: AsyncSectionResult<SeverityBreakdown>): KpiDisplay {
  switch (section.state.status) {
    case "loading":
      return { state: "loading" };
    case "success":
      return { state: "value", value: String(section.state.data.critical) };
    case "empty":
      return { state: "value", value: "0" };
    case "unavailable":
      return { state: "preview", previewReason: "Not configured" };
    case "error":
      return { state: "error" };
  }
}

/** Unlike the count above, `empty`/a `null` score is NOT "0%" — the
 * backend's own contract (`ComplianceScoreResource.score`) forbids
 * coercing "nothing determinate evaluated" into a number, so this
 * renders as preview/no-data instead. */
function complianceScoreKpi(section: AsyncSectionResult<ComplianceScoreResource | null>): KpiDisplay {
  switch (section.state.status) {
    case "loading":
      return { state: "loading" };
    case "success":
      return { state: "value", value: `${Math.round(section.state.data!.score!)}%` };
    case "empty":
      return { state: "preview", previewReason: "No score computed yet" };
    case "unavailable":
      return { state: "preview", previewReason: "Not configured" };
    case "error":
      return { state: "error" };
  }
}
