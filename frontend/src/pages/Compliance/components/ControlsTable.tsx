import { ChevronRight, FileCheck2 } from "lucide-react";

import { EmptyState, ErrorState, SeverityBadge, Skeleton } from "@/components/ui";
import { CONTROL_STATUS_PRESENTATION } from "@/lib/compliance/controls";
import type { AggregatedControl } from "@/lib/compliance/controls";
import { formatWhen } from "@/lib/utils/humanize";
import { cn } from "@/lib/utils/cn";
import type { ControlsState } from "@/pages/Compliance/hooks/useComplianceControls";

const COLUMNS = ["Status", "Control", "Domain", "Framework", "Severity", "Findings", "Resources", "Last Evaluated", ""];

export interface ControlsTableProps {
  state: ControlsState;
  controls: AggregatedControl[];
  selectedId: string | null;
  onSelect: (control: AggregatedControl) => void;
  onRetry: () => void;
  onClearFilters: () => void;
}

/**
 * The controls workspace.
 *
 * Deliberately absent versus the reference: a control **title** column.
 * Findings carry `control_id` ("A.8.24") but no human-readable control
 * name — the catalog that holds titles is not served by any endpoint,
 * so a title would have to be written here, which would be inventing
 * framework content. The id is shown alone rather than paired with
 * fabricated prose.
 */
export function ControlsTable({
  state,
  controls,
  selectedId,
  onSelect,
  onRetry,
  onClearFilters,
}: ControlsTableProps) {
  if (state.status === "loading") {
    return (
      <div className="overflow-hidden rounded-lg border border-border bg-surface">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-14 w-full rounded-none" />
        ))}
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="rounded-lg border border-border bg-surface p-6">
        <ErrorState
          title="Unable to load compliance data"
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

  if (state.status === "empty" || controls.length === 0) {
    const filtered = state.status === "empty" ? state.filtered : true;
    return (
      <div className="rounded-lg border border-border bg-surface p-6">
        <EmptyState
          icon={<FileCheck2 className="size-5" aria-hidden="true" />}
          title="No compliance controls found"
          description={
            filtered
              ? "No controls match the selected framework or filters."
              : "No findings have been recorded for this framework yet, so no controls can be shown."
          }
          action={
            filtered ? (
              <button type="button" onClick={onClearFilters} className="text-label text-primary hover:underline">
                Clear filters
              </button>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <>
      <div className="hidden overflow-hidden rounded-lg border border-border bg-surface md:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse text-left">
            <caption className="sr-only">Compliance controls observed in findings</caption>
            <thead>
              <tr className="border-b border-border bg-surface-secondary/40">
                {COLUMNS.map((col, i) => (
                  <th
                    key={col || `a-${i}`}
                    scope="col"
                    aria-label={col ? undefined : "Actions"}
                    className="px-4 py-2.5 text-caption font-semibold whitespace-nowrap"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {controls.map((c) => {
                const key = `${c.framework}:${c.controlId}`;
                const presentation = CONTROL_STATUS_PRESENTATION[c.status];
                return (
                  <tr
                    key={key}
                    onClick={() => onSelect(c)}
                    aria-selected={key === selectedId}
                    className={cn(
                      "cursor-pointer border-b border-border last:border-0 transition-colors duration-150",
                      key === selectedId ? "bg-cyan-soft/60" : "hover:bg-surface-secondary/60",
                    )}
                  >
                    <td className="px-4 py-3">
                      <span
                        title={presentation.meaning}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-caption font-semibold",
                          presentation.className,
                        )}
                      >
                        <span className={cn("size-1.5 rounded-full", presentation.dotClassName)} aria-hidden="true" />
                        {presentation.label}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-body font-medium text-primary">{c.controlId}</span>
                    </td>
                    <td className="px-4 py-3 text-body-secondary">{c.domains.join(", ")}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-body-secondary">{c.framework}</td>
                    <td className="px-4 py-3">
                      {c.severity ? <SeverityBadge severity={c.severity} /> : <span className="text-body-secondary">—</span>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-body-secondary">
                      {c.failingCount > 0 ? (
                        <span className="text-primary">{c.failingCount} failing</span>
                      ) : (
                        `${c.findingCount} checks`
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-body-secondary">{c.resourceIds.length}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-body-secondary">{formatWhen(c.lastEvaluated)}</td>
                    <td className="px-4 py-3 text-right">
                      <ChevronRight className="ml-auto size-4 text-muted" aria-hidden="true" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile: cards, prioritised status > control > domain > framework
          > severity > findings, per the responsive brief. */}
      <ul className="flex flex-col gap-3 md:hidden">
        {controls.map((c) => {
          const key = `${c.framework}:${c.controlId}`;
          const presentation = CONTROL_STATUS_PRESENTATION[c.status];
          return (
            <li key={key}>
              <button
                type="button"
                onClick={() => onSelect(c)}
                aria-pressed={key === selectedId}
                className={cn(
                  "flex w-full flex-col gap-2 rounded-lg border bg-surface p-4 text-left transition-colors duration-150",
                  key === selectedId ? "border-primary/40 bg-cyan-soft/40" : "border-border hover:bg-surface-secondary/60",
                )}
              >
                <span
                  className={cn(
                    "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-caption font-semibold",
                    presentation.className,
                  )}
                >
                  <span className={cn("size-1.5 rounded-full", presentation.dotClassName)} aria-hidden="true" />
                  {presentation.label}
                </span>
                <span className="text-body font-medium text-text">{c.controlId}</span>
                <span className="text-caption">
                  {c.domains.join(", ")} · {c.framework}
                </span>
                <span className="flex items-center gap-3">
                  {c.severity && <SeverityBadge severity={c.severity} />}
                  <span className="text-caption">{c.findingCount} findings</span>
                  <span className="text-caption">{c.resourceIds.length} resources</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
