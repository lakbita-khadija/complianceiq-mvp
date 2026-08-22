import { ArrowDown, ArrowUp, ChevronRight } from "lucide-react";

import { EmptyState, ErrorState, SeverityBadge, Skeleton, StatusBadge } from "@/components/ui";
import type { FindingResource, FindingSort } from "@/lib/api/findings";
import { formatTimestamp, humanizeRuleId } from "@/lib/utils/humanize";
import { cn } from "@/lib/utils/cn";
import type { FindingsQueryState } from "@/pages/Findings/hooks/useFindingsQuery";

export interface FindingsTableProps {
  state: FindingsQueryState;
  sort: FindingSort;
  onSortChange: (sort: FindingSort) => void;
  selectedId: string | null;
  onSelect: (finding: FindingResource) => void;
  onRetry: () => void;
  onClearFilters: () => void;
  /** Client-side text filter applied to the current page only. */
  search: string;
}

/**
 * The dense findings table.
 *
 * Columns are the reference's, minus the ones the API can't fill:
 *
 * - **No "Updated" column.** `FindingResource` has exactly one
 *   timestamp, `detected_at`. There is no first-seen/last-updated
 *   split to render, so one "Detected" column carries the real value.
 * - **"Cloud / Account"** shows `account_id` and `region`, which are
 *   real fields. The provider itself is not on the finding (it's a
 *   filter only), so no provider logo is drawn per row.
 * - **No row checkboxes.** The reference offers bulk selection, which
 *   implies a bulk action; every finding route is a GET, so there is
 *   nothing a selection could do.
 */
export function FindingsTable({
  state,
  sort,
  onSortChange,
  selectedId,
  onSelect,
  onRetry,
  onClearFilters,
  search,
}: FindingsTableProps) {
  if (state.status === "loading") {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="rounded-lg border border-border bg-surface p-6">
        <ErrorState
          title="Findings unavailable"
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
        {state.filtered ? (
          <EmptyState
            title="No findings match these filters"
            description="Try widening or clearing your filters."
            action={
              <button type="button" onClick={onClearFilters} className="text-label text-primary hover:underline">
                Clear all filters
              </button>
            }
          />
        ) : (
          <EmptyState
            title="No security findings yet"
            description="Run your first cloud scan to start detecting findings across your environment."
          />
        )}
      </div>
    );
  }

  const rows = filterRows(state.page.items, search);

  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-surface p-6">
        <EmptyState
          title="Nothing on this page matches your text filter"
          description="This box filters the current page only — try a different page, or clear the text."
        />
      </div>
    );
  }

  // Three classes on the scroll container are load-bearing, all so the
  // TABLE scrolls sideways and the PAGE never does:
  //   min-w-0    — without it this flex child inherits `min-width: auto`
  //                and sizes itself to the table's 900px min-width.
  //   max-w-full — belt and braces against the same.
  //   relative   — `sr-only` is `position: absolute`; with no positioned
  //                ancestor its containing block is the viewport, so the
  //                header's screen-reader span lands ~1148px out and
  //                stretches the document's scrollWidth even though the
  //                table itself is correctly contained. Verified.
  return (
    <div className="relative min-w-0 max-w-full overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full min-w-[900px] border-collapse text-left">
        <caption className="sr-only">
          Security findings, sorted by {sort === "severity_desc" ? "severity" : "detection time"}
        </caption>
        <thead>
          <tr className="border-b border-border bg-surface-secondary/40">
            <th scope="col" className="px-4 py-2.5 text-caption font-semibold">
              Finding
            </th>
            <SortableHeader
              label="Severity"
              active={sort === "severity_desc"}
              direction="desc"
              onClick={() => onSortChange("severity_desc")}
            />
            <th scope="col" className="px-4 py-2.5 text-caption font-semibold">
              Status
            </th>
            <th scope="col" className="px-4 py-2.5 text-caption font-semibold">
              Resource
            </th>
            <th scope="col" className="px-4 py-2.5 text-caption font-semibold">
              Account / Region
            </th>
            <SortableHeader
              label="Detected"
              active={sort.startsWith("detected_at")}
              direction={sort === "detected_at_asc" ? "asc" : "desc"}
              onClick={() =>
                onSortChange(sort === "detected_at_desc" ? "detected_at_asc" : "detected_at_desc")
              }
            />
            <th scope="col" className="w-10 px-4 py-2.5">
              <span className="sr-only">Open details</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((finding) => {
            const selected = finding.id === selectedId;
            return (
              <tr
                key={finding.id}
                onClick={() => onSelect(finding)}
                tabIndex={0}
                role="button"
                aria-label={`Open details for ${humanizeRuleId(finding.rule_id)} on ${finding.resource_id}`}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(finding);
                  }
                }}
                className={cn(
                  "cursor-pointer border-b border-border last:border-0 transition-colors duration-150",
                  selected ? "bg-cyan-soft" : "hover:bg-surface-secondary/60",
                )}
              >
                <td className="px-4 py-3">
                  <p className="text-body text-text">{humanizeRuleId(finding.rule_id)}</p>
                  <p className="text-caption">
                    {finding.framework} · {finding.control_id}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <SeverityBadge severity={finding.severity} />
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={finding.status} />
                </td>
                <td className="px-4 py-3">
                  <p className="text-body-secondary">{finding.resource_id}</p>
                  <p className="text-caption">{finding.domain}</p>
                </td>
                <td className="px-4 py-3">
                  <p className="text-body-secondary">{finding.account_id ?? "—"}</p>
                  <p className="text-caption">{finding.region ?? "—"}</p>
                </td>
                <td className="px-4 py-3 text-body-secondary">{formatTimestamp(finding.detected_at)}</td>
                <td className="px-4 py-3">
                  <ChevronRight className="size-4 text-muted" aria-hidden="true" />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SortableHeader({
  label,
  active,
  direction,
  onClick,
}: {
  label: string;
  active: boolean;
  direction: "asc" | "desc";
  onClick: () => void;
}) {
  return (
    <th
      scope="col"
      aria-sort={active ? (direction === "asc" ? "ascending" : "descending") : "none"}
      className="px-4 py-2.5 text-caption font-semibold"
    >
      <button
        type="button"
        onClick={onClick}
        className={cn("inline-flex items-center gap-1 hover:text-text", active && "text-text")}
      >
        {label}
        {active &&
          (direction === "asc" ? (
            <ArrowUp className="size-3" aria-hidden="true" />
          ) : (
            <ArrowDown className="size-3" aria-hidden="true" />
          ))}
      </button>
    </th>
  );
}

/** Client-side, current-page-only: the API has no text-search
 * parameter, and the filter bar's placeholder says so explicitly. */
function filterRows(items: FindingResource[], search: string): FindingResource[] {
  const term = search.trim().toLowerCase();
  if (!term) return items;
  return items.filter((f) =>
    [f.resource_id, f.rule_id, f.control_id, f.framework, f.domain]
      .join(" ")
      .toLowerCase()
      .includes(term),
  );
}
