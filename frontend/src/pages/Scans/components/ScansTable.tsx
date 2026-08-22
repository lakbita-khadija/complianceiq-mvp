import { AlertTriangle, ChevronRight, ServerCog } from "lucide-react";
import { Link } from "react-router-dom";

import { EmptyState, ErrorState, ScanStatusBadge, Skeleton } from "@/components/ui";
import type { ScanResource } from "@/lib/api/scans";
import { describeRegions, providerLabel } from "@/lib/scans/scope";
import { hasIncompleteCoverage } from "@/lib/scans/status";
import { formatDuration, formatWhen } from "@/lib/utils/humanize";
import { cn } from "@/lib/utils/cn";
import { ROUTES } from "@/routes/paths";
import type { ScansQueryState } from "@/pages/Scans/hooks/useScansQuery";

const COLUMNS = ["Status", "Scan", "Provider", "Scope", "Started", "Duration", "Findings", "Result", ""];

export interface ScansTableProps {
  state: ScansQueryState;
  selectedKey: string | null;
  onSelect: (scan: ScanResource) => void;
  onRetry: () => void;
}

/**
 * The scan workspace: a dense table on desktop, stacked cards below
 * `md` (§26 — a squeezed desktop table is not a mobile experience).
 *
 * Every column maps to a real `ScanResource` field. The reference
 * design's environment names ("Production", "Staging", "Sandbox") are
 * absent because the scan contract has no environment concept at all —
 * scope is provider + account/directory + regions, and that is what is
 * shown.
 */
export function ScansTable({ state, selectedKey, onSelect, onRetry }: ScansTableProps) {
  if (state.status === "loading") {
    return (
      <div className="overflow-hidden rounded-lg border border-border bg-surface">
        <div className="flex flex-col gap-px">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-none" />
          ))}
        </div>
      </div>
    );
  }

  if (state.status === "unavailable") {
    return (
      <div className="rounded-lg border border-border bg-surface p-6">
        <EmptyState
          icon={<ServerCog className="size-5" aria-hidden="true" />}
          title="Scanning is not configured on this deployment"
          description="ComplianceIQ's scan service reports that it is unavailable. An operator needs to configure cloud credentials, a rule catalog path, and tenant→account bindings before scan history can be recorded or read."
        />
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="rounded-lg border border-border bg-surface p-6">
        <ErrorState
          title="Unable to load scans"
          description={state.message}
          action={
            <button type="button" onClick={onRetry} className="text-label text-primary hover:underline">
              Retry
            </button>
          }
        />
      </div>
    );
  }

  if (state.status === "empty") {
    return (
      <div className="rounded-lg border border-border bg-surface p-6">
        <EmptyState
          icon={<ServerCog className="size-5" aria-hidden="true" />}
          title="No scans have been recorded yet"
          description="Once a cloud security assessment runs, its history and results appear here."
        />
      </div>
    );
  }

  const scans = state.page.items;

  return (
    <>
      {/* Desktop / tablet */}
      <div className="hidden overflow-hidden rounded-lg border border-border bg-surface md:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left">
            <caption className="sr-only">Cloud security assessment history</caption>
            <thead>
              <tr className="border-b border-border bg-surface-secondary/40">
                {COLUMNS.map((col, i) => (
                  <th
                    key={col || `action-${i}`}
                    scope="col"
                    // The actions column is named on the header itself
                    // rather than with an `sr-only` span: that span is
                    // absolutely positioned, so inside this horizontally
                    // scrolled table it escapes the scroll container and
                    // widens the whole document.
                    aria-label={col ? undefined : "Actions"}
                    className="px-4 py-2.5 text-caption font-semibold whitespace-nowrap"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {scans.map((scan) => (
                <ScanRow
                  key={scan.scan_key}
                  scan={scan}
                  selected={scan.scan_key === selectedKey}
                  onSelect={() => onSelect(scan)}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile */}
      <ul className="flex flex-col gap-3 md:hidden">
        {scans.map((scan) => (
          <li key={scan.scan_key}>
            <ScanCard scan={scan} selected={scan.scan_key === selectedKey} onSelect={() => onSelect(scan)} />
          </li>
        ))}
      </ul>
    </>
  );
}

function ScanRow({ scan, selected, onSelect }: { scan: ScanResource; selected: boolean; onSelect: () => void }) {
  const duration = formatDuration(scan.duration_seconds);
  const regions = describeRegions(scan);

  return (
    <tr
      onClick={onSelect}
      aria-selected={selected}
      className={cn(
        "cursor-pointer border-b border-border last:border-0 transition-colors duration-150",
        selected ? "bg-cyan-soft/60" : "hover:bg-surface-secondary/60",
      )}
    >
      <td className="px-4 py-3">
        <ScanStatusBadge status={scan.status} />
      </td>
      <td className="max-w-[240px] px-4 py-3">
        <p className="truncate text-body text-text">{scan.scan_key}</p>
        <p className="text-caption">Security assessment</p>
      </td>
      <td className="px-4 py-3 whitespace-nowrap text-body-secondary">{providerLabel(scan.provider)}</td>
      <td className="max-w-[200px] px-4 py-3">
        <p className="truncate text-body-secondary">{scan.account_id ?? scan.directory_id ?? "—"}</p>
        {regions && <p className="truncate text-caption">{regions}</p>}
      </td>
      <td className="px-4 py-3 whitespace-nowrap text-body-secondary">{formatWhen(scan.started_at)}</td>
      <td className="px-4 py-3 whitespace-nowrap text-body-secondary">{duration ?? "—"}</td>
      <td className="px-4 py-3 whitespace-nowrap">
        <FindingsLink scan={scan} />
      </td>
      <td className="px-4 py-3 whitespace-nowrap">
        <ResultCell scan={scan} />
      </td>
      <td className="px-4 py-3 text-right">
        <ChevronRight className="ml-auto size-4 text-muted" aria-hidden="true" />
      </td>
    </tr>
  );
}

function ScanCard({ scan, selected, onSelect }: { scan: ScanResource; selected: boolean; onSelect: () => void }) {
  const duration = formatDuration(scan.duration_seconds);
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "flex w-full flex-col gap-2 rounded-lg border bg-surface p-4 text-left transition-colors duration-150",
        selected ? "border-primary/40 bg-cyan-soft/40" : "border-border hover:bg-surface-secondary/60",
      )}
    >
      <ScanStatusBadge status={scan.status} className="w-fit" />
      <p className="break-all text-body font-medium text-text">{scan.scan_key}</p>
      <p className="text-caption">
        {providerLabel(scan.provider)}
        {scan.account_id || scan.directory_id ? ` · ${scan.account_id ?? scan.directory_id}` : ""}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption">
        <span>{formatWhen(scan.started_at)}</span>
        <span>{duration ?? "—"}</span>
        <span className="text-text">{scan.finding_count} findings</span>
      </div>
    </button>
  );
}

/** `finding_count` is a real integer. It links into Findings scoped to
 * this scan via the API's real `scan_key` filter. */
function FindingsLink({ scan }: { scan: ScanResource }) {
  if (scan.finding_count === 0) {
    return <span className="text-body-secondary">—</span>;
  }
  return (
    <Link
      to={`${ROUTES.findings}?scan_key=${encodeURIComponent(scan.scan_key)}`}
      onClick={(e) => e.stopPropagation()}
      className="text-body text-primary hover:underline"
    >
      {scan.finding_count} findings
    </Link>
  );
}

/** Result is derived only from real fields: the status itself, plus
 * `error_count` — which is what makes `partial` meaningful. */
function ResultCell({ scan }: { scan: ScanResource }) {
  const incomplete = hasIncompleteCoverage(scan.status);
  if (!incomplete) {
    return <span className="text-body-secondary">{scan.status === "completed" ? "Complete" : "—"}</span>;
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-body-secondary">
      <AlertTriangle className="size-3.5 shrink-0 text-warning" aria-hidden="true" />
      {scan.error_count > 0 ? `${scan.error_count} ${scan.error_count === 1 ? "error" : "errors"}` : "Incomplete"}
    </span>
  );
}
