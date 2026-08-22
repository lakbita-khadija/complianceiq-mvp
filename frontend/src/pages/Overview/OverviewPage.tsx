import { Calendar, RefreshCw } from "lucide-react";

import { PageContainer } from "@/components/layout";
import { Tooltip } from "@/components/ui";
import { CloudEnvironmentCard } from "@/pages/Overview/components/CloudEnvironmentCard";
import { CompliancePostureCard } from "@/pages/Overview/components/CompliancePostureCard";
import { KpiStrip } from "@/pages/Overview/components/KpiStrip";
import { RecentCriticalFindingsTable } from "@/pages/Overview/components/RecentCriticalFindingsTable";
import { SecurityPostureCard } from "@/pages/Overview/components/SecurityPostureCard";
import { TopCriticalRisksCard } from "@/pages/Overview/components/TopCriticalRisksCard";
import { useComplianceScore } from "@/pages/Overview/hooks/useComplianceScore";
import { useFrameworkScores } from "@/pages/Overview/hooks/useFrameworkScores";
import { useRecentFailingFindings } from "@/pages/Overview/hooks/useRecentFailingFindings";
import { useSeverityBreakdown } from "@/pages/Overview/hooks/useSeverityBreakdown";
import { useTopCriticalRisks } from "@/pages/Overview/hooks/useTopCriticalRisks";

/**
 * The Executive Security Overview. Every section below owns its own
 * independent fetch (§18/§25: parallel, isolated failure) — this page
 * only composes them and wires the manual refresh control to all of
 * them at once. `severity` is shared between `SecurityPostureCard` and
 * `KpiStrip`'s Critical Findings KPI; `topRisks`/`recentFindings` are
 * separate real queries (see their hooks' own docs for why they aren't
 * merged into one).
 */
export function OverviewPage() {
  const severity = useSeverityBreakdown();
  const complianceScore = useComplianceScore();
  const frameworks = useFrameworkScores();
  const topRisks = useTopCriticalRisks(4);
  const recentFindings = useRecentFailingFindings(8);

  function refreshAll() {
    severity.retry();
    complianceScore.retry();
    frameworks.retry();
    topRisks.retry();
    recentFindings.retry();
  }

  return (
    <PageContainer constrained className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-page-title text-text">Security Overview</h1>
          <p className="text-body-secondary mt-1">
            Unified visibility into your cloud security posture, compliance and risk.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Real if available; Core's scan-listing endpoint is not
              configured in this deployment (see CloudEnvironmentCard's
              docs for the same, verified gap) — "No scan yet" is
              therefore the honest answer, not a placeholder. */}
          <span className="text-caption">No scan yet</span>
          <Tooltip content="Refresh all sections">
            <button
              type="button"
              onClick={refreshAll}
              aria-label="Refresh dashboard"
              className="flex size-8 items-center justify-center rounded-md border border-border bg-surface text-text-secondary transition-colors duration-150 hover:bg-surface-secondary hover:text-text"
            >
              <RefreshCw className="size-4" aria-hidden="true" />
            </button>
          </Tooltip>
          <Tooltip content="Date range filtering is not available yet">
            <button
              type="button"
              disabled
              aria-label="Date range (not yet available)"
              className="flex cursor-not-allowed items-center gap-2 rounded-md border border-border bg-surface px-3 py-1.5 text-label text-muted"
            >
              <Calendar className="size-4" aria-hidden="true" />
              Last 7 days
            </button>
          </Tooltip>
        </div>
      </div>

      {/* Hero + KPI strip share one row at desktop width — the
          asymmetric composition §30 asks for, not a uniform grid of
          equal cards. Stacks below `xl` where there isn't room for
          both at a readable size. */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_2fr]">
        <SecurityPostureCard severity={severity} />
        <KpiStrip severity={severity} complianceScore={complianceScore} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <CompliancePostureCard frameworks={frameworks} />
        <TopCriticalRisksCard risks={topRisks} />
        <CloudEnvironmentCard />
      </div>

      <RecentCriticalFindingsTable findings={recentFindings} />
    </PageContainer>
  );
}
