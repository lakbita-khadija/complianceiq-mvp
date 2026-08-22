import { RefreshCw } from "lucide-react";
import { useCallback, useMemo, useState } from "react";

import { PageContainer } from "@/components/layout";
import { EmptyState, ErrorState, Tooltip } from "@/components/ui";
import type { FindingFilters } from "@/lib/api/findings";
import { listScores } from "@/lib/api/scores";
import type { ComplianceScoreResource } from "@/lib/api/scores";
import type { AggregatedControl } from "@/lib/compliance/controls";
import { useAsyncSection } from "@/hooks/useAsyncSection";
import { ComplianceOverviewCard } from "@/pages/Compliance/components/ComplianceOverviewCard";
import { CompliancePostureCard } from "@/pages/Compliance/components/CompliancePostureCard";
import { ControlDrawer } from "@/pages/Compliance/components/ControlDrawer";
import { ControlsFilterBar } from "@/pages/Compliance/components/ControlsFilterBar";
import { ControlsTable } from "@/pages/Compliance/components/ControlsTable";
import { FrameworkSelector } from "@/pages/Compliance/components/FrameworkSelector";
import { StatusDistribution } from "@/pages/Compliance/components/StatusDistribution";
import { useComplianceControls } from "@/pages/Compliance/hooks/useComplianceControls";

/**
 * The Compliance workspace.
 *
 * Two real backend sources, and no third:
 *  1. `GET /api/v1/scores?scope=framework` for the framework list and
 *     each framework's server-computed score, coverage and counts.
 *  2. `GET /api/v1/findings?framework=...` for the controls workspace,
 *     aggregated by `control_id` (see `lib/compliance/controls.ts` for
 *     why aggregation is the only honest route to control-level data).
 *
 * There is no compliance/controls endpoint in this backend, so nothing
 * here reads one.
 */
/** Stable empty arrays. Returning a fresh `[]` from a conditional would
 * give every downstream `useMemo` a new dependency each render, which
 * silently defeats the memoisation. */
const NO_FRAMEWORKS: ComplianceScoreResource[] = [];
const NO_CONTROLS: AggregatedControl[] = [];

export function CompliancePage() {
  const [selectedFramework, setSelectedFramework] = useState<string | null>(null);
  const [filters, setFilters] = useState<FindingFilters>({});
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<AggregatedControl | null>(null);

  const frameworks = useAsyncSection<ComplianceScoreResource[]>(
    async () => (await listScores("framework", 50)).items,
    (items) => items.length === 0,
    [],
  );

  const frameworkList = frameworks.state.status === "success" ? frameworks.state.data : NO_FRAMEWORKS;

  // Derived, not an effect: the active framework is the explicit choice
  // when there is one, otherwise the first the backend returned. This
  // needs no state sync and cannot render a frame with nothing selected.
  const activeFramework = selectedFramework ?? frameworkList[0]?.scope_value ?? null;

  const activeFilters = useMemo<FindingFilters>(
    () => (activeFramework ? { ...filters, framework: activeFramework } : filters),
    [filters, activeFramework],
  );

  const controlsQuery = useComplianceControls(activeFilters);

  const selectedScore = frameworkList.find((f) => f.scope_value === activeFramework) ?? null;

  const allControls =
    controlsQuery.state.status === "success" ? controlsQuery.state.data.controls : NO_CONTROLS;

  // Free text narrows the loaded rows only: the findings API has no
  // text-search parameter, matching the convention on Findings.
  const visibleControls = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return allControls;
    return allControls.filter(
      (c) =>
        c.controlId.toLowerCase().includes(term) ||
        c.framework.toLowerCase().includes(term) ||
        c.domains.some((d) => d.toLowerCase().includes(term)) ||
        c.findings.some((f) => f.rule_id.toLowerCase().includes(term)),
    );
  }, [allControls, search]);

  const domainOptions = useMemo(
    () => [...new Set(allControls.flatMap((c) => c.domains))].sort(),
    [allControls],
  );

  const clearAll = useCallback(() => {
    setFilters({});
    setSearch("");
  }, []);

  const refreshAll = useCallback(() => {
    frameworks.retry();
    controlsQuery.refetch();
  }, [frameworks, controlsQuery]);

  const loadingFrameworks = frameworks.state.status === "loading";
  const truncated =
    controlsQuery.state.status === "success" && controlsQuery.state.data.truncated;

  return (
    <div className="flex h-full min-h-0">
      <PageContainer className="flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-page-title text-text">Compliance</h1>
            <p className="text-body-secondary mt-1">
              Monitor cloud compliance posture across security frameworks and controls.
            </p>
          </div>
          <button
            type="button"
            onClick={refreshAll}
            aria-label="Refresh compliance data"
            className="flex h-9 items-center gap-2 rounded-md border border-border bg-surface px-3 text-label text-text-secondary transition-colors duration-150 hover:bg-surface-secondary hover:text-text"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Refresh
          </button>
        </div>

        {frameworks.state.status === "error" ? (
          <div className="rounded-lg border border-border bg-surface p-6">
            <ErrorState
              title="Unable to load compliance data"
              description="We couldn't retrieve the current compliance data."
              action={
                <button type="button" onClick={frameworks.retry} className="text-label text-primary hover:underline">
                  Retry
                </button>
              }
            />
          </div>
        ) : frameworks.state.status === "empty" || frameworks.state.status === "unavailable" ? (
          <div className="rounded-lg border border-border bg-surface p-6">
            <EmptyState
              title="No compliance data available"
              description="No framework scores have been computed yet. Run a cloud scan to begin building compliance posture."
            />
          </div>
        ) : (
          <>
            <FrameworkSelector
              frameworks={frameworkList}
              selected={activeFramework}
              onSelect={(fw) => {
                setSelectedFramework(fw);
                setSelected(null);
              }}
              loading={loadingFrameworks}
            />

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[320px_1fr]">
              <CompliancePostureCard score={selectedScore} loading={loadingFrameworks} />
              <div className="flex flex-col gap-4">
                <StatusDistribution score={selectedScore} loading={loadingFrameworks} />
                <ComplianceOverviewCard
                  score={selectedScore}
                  controls={controlsQuery.state.status === "success" ? allControls : null}
                  loading={loadingFrameworks}
                />
              </div>
            </div>

            <ControlsFilterBar
              filters={filters}
              onChange={setFilters}
              search={search}
              onSearchChange={setSearch}
              onClearAll={clearAll}
              domainOptions={domainOptions}
            />

            {truncated && (
              <Tooltip content="The findings API caps a page at 100 rows">
                <p className="text-caption">
                  Showing controls derived from the {controlsQuery.state.status === "success" ? controlsQuery.state.data.windowSize : 0} most
                  recent of {controlsQuery.state.status === "success" ? controlsQuery.state.data.total : 0} matching findings.
                </p>
              </Tooltip>
            )}

            <ControlsTable
              state={controlsQuery.state}
              controls={visibleControls}
              selectedId={selected ? `${selected.framework}:${selected.controlId}` : null}
              onSelect={setSelected}
              onRetry={controlsQuery.refetch}
              onClearFilters={clearAll}
            />

            {controlsQuery.state.status === "success" && visibleControls.length > 0 && (
              <p className="text-caption">
                {visibleControls.length} {visibleControls.length === 1 ? "control" : "controls"} observed in findings
              </p>
            )}
          </>
        )}
      </PageContainer>

      {selected && (
        <ControlDrawer
          // Keyed so switching controls remounts the panel, resetting its
          // local view state without an effect.
          key={`${selected.framework}:${selected.controlId}`}
          control={selected}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
