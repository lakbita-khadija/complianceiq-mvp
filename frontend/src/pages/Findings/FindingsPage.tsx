import { RefreshCw } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { PageContainer } from "@/components/layout";
import { Tooltip } from "@/components/ui";
import type { FindingFilters, FindingResource, FindingSeverity, FindingSort } from "@/lib/api/findings";
import { FindingDrawer } from "@/pages/Findings/components/FindingDrawer";
import { FindingsFilterBar } from "@/pages/Findings/components/FindingsFilterBar";
import { FindingsPagination } from "@/pages/Findings/components/FindingsPagination";
import { FindingsSummaryStrip } from "@/pages/Findings/components/FindingsSummaryStrip";
import { FindingsTable } from "@/pages/Findings/components/FindingsTable";
import { useFindingDetail } from "@/pages/Findings/hooks/useFindingDetail";
import { useFindingsQuery } from "@/pages/Findings/hooks/useFindingsQuery";
import { useFindingsSummary } from "@/pages/Findings/hooks/useFindingsSummary";

const DEFAULT_LIMIT = 25;

/**
 * The Findings console: summary strip, filter toolbar, dense table, and
 * an investigation drawer — the reference image's structure, populated
 * strictly from fields `GET /api/v1/findings` actually returns.
 *
 * State lives here (filters, sort, paging, selection) so the three data
 * hooks stay pure functions of it, and so clearing a filter resets
 * paging in one place rather than three.
 */
export function FindingsPage() {
  // Seeded from the URL so Scans can deep-link into findings for one
  // scan (`/findings?scan_key=…`) using the API's real `scan_key`
  // filter. Read once, as the initial value only — this stays an
  // uncontrolled-by-URL page thereafter, so no existing behaviour
  // changes when the parameter is absent.
  const [searchParams] = useSearchParams();
  const [filters, setFilters] = useState<FindingFilters>(() => {
    const scanKey = searchParams.get("scan_key");
    return scanKey ? { scanKey } : {};
  });
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<FindingSort>("detected_at_desc");
  const [limit, setLimit] = useState(DEFAULT_LIMIT);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<FindingResource | null>(null);

  const query = useFindingsQuery({ filters, sort, limit, offset });
  const summary = useFindingsSummary(filters);
  const detail = useFindingDetail(selected?.id ?? null);

  // Any change to what is being asked for must return to page 1 —
  // otherwise a narrower filter can leave the view stranded on an
  // offset past the end of the new result set.
  const applyFilters = useCallback((next: FindingFilters) => {
    setFilters(next);
    setOffset(0);
  }, []);

  const clearAll = useCallback(() => {
    setFilters({});
    setSearch("");
    setOffset(0);
  }, []);

  const toggleSeverity = useCallback(
    (severity: FindingSeverity) => {
      applyFilters({
        ...filters,
        severity: filters.severity === severity ? undefined : severity,
        // The strip's cards count failing findings, so selecting one
        // scopes the table the same way — otherwise the number on the
        // card wouldn't match the rows it produces.
        status: filters.severity === severity ? filters.status : "fail",
      });
    },
    [applyFilters, filters],
  );

  const refreshAll = useCallback(() => {
    query.refetch();
    summary.retry();
  }, [query, summary]);

  const totalLabel = useMemo(() => {
    if (query.state.status === "success") return `${query.state.page.total} findings`;
    if (query.state.status === "empty") return "0 findings";
    return null;
  }, [query.state]);

  return (
    <div className="flex h-full min-h-0">
      <PageContainer className="flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-page-title text-text">Findings</h1>
            <p className="text-body-secondary mt-1">
              Security issues detected across your cloud environment
            </p>
          </div>
          <div className="flex items-center gap-2">
            {totalLabel && <span className="text-caption">{totalLabel}</span>}
            <Tooltip content="Refresh findings">
              <button
                type="button"
                onClick={refreshAll}
                aria-label="Refresh findings"
                className="flex h-9 items-center gap-2 rounded-md border border-border bg-surface px-3 text-label text-text-secondary transition-colors duration-150 hover:bg-surface-secondary hover:text-text"
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                Refresh
              </button>
            </Tooltip>
          </div>
        </div>

        <FindingsSummaryStrip
          summary={summary}
          activeSeverity={filters.severity}
          onSeverityToggle={toggleSeverity}
        />

        <FindingsFilterBar
          filters={filters}
          onChange={applyFilters}
          search={search}
          onSearchChange={setSearch}
          onClearAll={clearAll}
        />

        <FindingsTable
          state={query.state}
          sort={sort}
          onSortChange={(next) => {
            setSort(next);
            setOffset(0);
          }}
          selectedId={selected?.id ?? null}
          onSelect={setSelected}
          onRetry={query.refetch}
          onClearFilters={clearAll}
          search={search}
        />

        {query.state.status === "success" && (
          <FindingsPagination
            page={query.state.page}
            onOffsetChange={setOffset}
            onLimitChange={(next) => {
              setLimit(next);
              setOffset(0);
            }}
          />
        )}
      </PageContainer>

      {selected && (
        <FindingDrawer summary={selected} detail={detail} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}
