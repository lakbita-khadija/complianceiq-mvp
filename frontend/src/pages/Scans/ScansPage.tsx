import { Plus, RefreshCw } from "lucide-react";
import { useCallback, useState } from "react";

import { PageContainer } from "@/components/layout";
import { Tooltip } from "@/components/ui";
import type { ScanResource } from "@/lib/api/scans";
import { useAuth } from "@/lib/auth/useAuth";
import { ActiveScanPanel } from "@/pages/Scans/components/ActiveScanPanel";
import { LastScanStrip } from "@/pages/Scans/components/LastScanStrip";
import { ScanDrawer } from "@/pages/Scans/components/ScanDrawer";
import { ScansPagination } from "@/pages/Scans/components/ScansPagination";
import { ScansSummaryStrip } from "@/pages/Scans/components/ScansSummaryStrip";
import { ScansTable } from "@/pages/Scans/components/ScansTable";
import { useScanDetail } from "@/pages/Scans/hooks/useScanDetail";
import { useScansQuery } from "@/pages/Scans/hooks/useScansQuery";
import { useScansSummary } from "@/pages/Scans/hooks/useScansSummary";

const DEFAULT_LIMIT = 25;

/**
 * The scan operations console.
 *
 * There is deliberately **no filter toolbar**. The reference design
 * shows Status / Provider / Account / Date dropdowns, but
 * `GET /api/v1/scans` accepts exactly two parameters — `limit` and
 * `offset` — and no filter of any kind. Building those dropdowns would
 * mean filtering only the rows already on screen while implying the
 * whole history had been searched, which is worse than not offering
 * them. See the Phase 4 report.
 */
export function ScansPage() {
  const [limit, setLimit] = useState(DEFAULT_LIMIT);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<ScanResource | null>(null);
  const { hasRole } = useAuth();

  const query = useScansQuery({ limit, offset });
  const summary = useScansSummary();
  const detail = useScanDetail(selected?.scan_key ?? null);

  const refreshAll = useCallback(() => {
    query.refetch();
    summary.retry();
  }, [query, summary]);

  const activeScan = summary.state.status === "success" ? summary.state.data.activeScan : null;

  return (
    <div className="flex h-full min-h-0">
      <PageContainer className="flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-page-title text-text">Scans</h1>
            <p className="text-body-secondary mt-1">
              Cloud security assessment history and scan operations
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={refreshAll}
              aria-label="Refresh scans"
              className="flex h-9 items-center gap-2 rounded-md border border-border bg-surface px-3 text-label text-text-secondary transition-colors duration-150 hover:bg-surface-secondary hover:text-text"
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              Refresh
            </button>
            <NewScanButton canSubmit={hasRole("scanner")} />
          </div>
        </div>

        <ScansSummaryStrip summary={summary} />
        <LastScanStrip summary={summary} />

        {activeScan && <ActiveScanPanel scan={activeScan} />}

        <ScansTable
          state={query.state}
          selectedKey={selected?.scan_key ?? null}
          onSelect={setSelected}
          onRetry={query.refetch}
        />

        {query.state.status === "success" && (
          <ScansPagination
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
        <ScanDrawer summary={selected} detail={detail} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}

/**
 * `POST /api/v1/scans` is a real, fully specified endpoint — and it is
 * wired to `_UnavailableScanSubmission` in every current composition
 * profile, so it answers 503 on any deployment this frontend can reach.
 *
 * The area is therefore reserved and visibly disabled rather than
 * either hidden or wired to a modal that would always fail on submit
 * (§5/§21). The `scanner` role is checked too, since that is the real
 * authorization requirement and a reader would be refused regardless.
 */
function NewScanButton({ canSubmit }: { canSubmit: boolean }) {
  // Short text for the tooltip (which is nowrap by design); the full
  // reason stays in the accessible name.
  const short = canSubmit ? "Scan submission is not configured here" : "Requires the 'scanner' role";
  const reason = canSubmit
    ? "Scan submission is not configured on this deployment. An operator must supply cloud credentials, a rule catalog path, and tenant-to-account bindings."
    : "Starting a scan requires the 'scanner' role.";

  return (
    <Tooltip content={short}>
      <button
        type="button"
        disabled
        aria-label={`New scan (unavailable): ${reason}`}
        className="flex h-9 cursor-not-allowed items-center gap-2 rounded-md border border-border bg-surface-secondary/60 px-3 text-label text-muted"
      >
        <Plus className="size-4" aria-hidden="true" />
        New Scan
      </button>
    </Tooltip>
  );
}
