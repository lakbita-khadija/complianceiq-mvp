import { Search, SlidersHorizontal } from "lucide-react";
import { useState } from "react";

import { Select } from "@/components/ui";
import type {
  FindingFilters,
  FindingLifecycleState,
  FindingSeverity,
  FindingStatus,
} from "@/lib/api/findings";
import { cn } from "@/lib/utils/cn";

const SEVERITY_OPTIONS = [
  { value: "critical", label: "Critical" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

const STATUS_OPTIONS = [
  { value: "fail", label: "Failing" },
  { value: "pass", label: "Passing" },
  { value: "unknown", label: "Inconclusive — unknown" },
  { value: "indeterminate", label: "Inconclusive — indeterminate" },
];

const PROVIDER_OPTIONS = [
  { value: "aws", label: "AWS" },
  { value: "azure", label: "Azure" },
];

const LIFECYCLE_OPTIONS = [
  { value: "open", label: "Open" },
  { value: "resolved", label: "Resolved" },
  { value: "reopened", label: "Reopened" },
  { value: "suppressed", label: "Suppressed" },
];

export interface FindingsFilterBarProps {
  filters: FindingFilters;
  onChange: (next: FindingFilters) => void;
  /** Free-text box value — a client-side resource/rule filter, kept
   * separate from `filters` because the API has no text-search
   * parameter (see the component docstring). */
  search: string;
  onSearchChange: (value: string) => void;
  onClearAll: () => void;
}

/**
 * Only filters the API actually accepts (verified against
 * `presentation/dependencies.py::finding_filters`): severity, status,
 * lifecycle_state, framework, domain, provider, resource_id, rule_id,
 * scan_key, account_id, detected_after/before.
 *
 * Two deliberate departures from the reference image:
 *
 * - **Search is client-side and scoped.** There is no full-text search
 *   parameter on `GET /findings`. Rather than pretend, the box filters
 *   the *current page* by resource id / rule id / control id and says
 *   so in its placeholder — never claiming to search the whole estate.
 * - **Lifecycle is filter-only.** The backend's `LifecycleState` is
 *   real and filterable, but `FindingResource` never returns it, so it
 *   appears here and nowhere in the table or drawer.
 *
 * "Resource Type" and "Account" dropdowns from the reference are not
 * pre-populated selects: the API exposes no endpoint enumerating a
 * tenant's accounts or resource types, so they'd be empty menus.
 * `account_id` is offered as a text input under "More filters" instead.
 */
export function FindingsFilterBar({
  filters,
  onChange,
  search,
  onSearchChange,
  onClearAll,
}: FindingsFilterBarProps) {
  const [showMore, setShowMore] = useState(false);

  const activeCount = Object.values(filters).filter((v) => v !== undefined && v !== "").length;

  function set<K extends keyof FindingFilters>(key: K, value: string) {
    onChange({ ...filters, [key]: value === "" ? undefined : (value as FindingFilters[K]) });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative min-w-[220px] flex-1">
          <label htmlFor="findings-search" className="sr-only">
            Filter this page by resource, rule or control
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            id="findings-search"
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter this page by resource, rule or control..."
            className="h-9 w-full rounded-md border border-border bg-surface pl-9 pr-3 text-body text-text placeholder:text-muted"
          />
        </div>

        <div className="w-[150px]">
          <Select
            label="Severity"
            placeholder="Severity"
            options={SEVERITY_OPTIONS}
            value={filters.severity ?? ""}
            onChange={(e) => set("severity", e.target.value)}
          />
        </div>

        <div className="w-[210px]">
          <Select
            label="Status"
            placeholder="Status"
            options={STATUS_OPTIONS}
            value={filters.status ?? ""}
            onChange={(e) => set("status", e.target.value)}
          />
        </div>

        <div className="w-[140px]">
          <Select
            label="Cloud"
            placeholder="Cloud"
            options={PROVIDER_OPTIONS}
            value={filters.provider ?? ""}
            onChange={(e) => set("provider", e.target.value)}
          />
        </div>

        <button
          type="button"
          onClick={() => setShowMore((v) => !v)}
          aria-expanded={showMore}
          className={cn(
            "flex h-9 items-center gap-2 rounded-md border border-border bg-surface px-3 text-label transition-colors duration-150 hover:bg-surface-secondary",
            showMore && "border-primary text-primary",
          )}
        >
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          More filters
        </button>

        {(activeCount > 0 || search !== "") && (
          <button
            type="button"
            onClick={onClearAll}
            className="ml-auto h-9 text-label text-primary hover:underline"
          >
            Clear all
          </button>
        )}
      </div>

      {showMore && (
        <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-2 xl:grid-cols-4">
          <Select
            label="Lifecycle state"
            hideLabel={false}
            placeholder="Any lifecycle state"
            options={LIFECYCLE_OPTIONS}
            value={filters.lifecycleState ?? ""}
            onChange={(e) => set("lifecycleState", e.target.value)}
          />
          <TextFilter
            label="Framework"
            placeholder="e.g. iso_27001"
            value={filters.framework ?? ""}
            onChange={(v) => set("framework", v)}
          />
          <TextFilter
            label="Risk domain"
            placeholder="e.g. storage"
            value={filters.domain ?? ""}
            onChange={(v) => set("domain", v)}
          />
          <TextFilter
            label="Account ID"
            placeholder="e.g. 111122223333"
            value={filters.accountId ?? ""}
            onChange={(v) => set("accountId", v)}
          />
          <TextFilter
            label="Resource ID"
            placeholder="Exact resource id"
            value={filters.resourceId ?? ""}
            onChange={(v) => set("resourceId", v)}
          />
          <TextFilter
            label="Rule ID"
            placeholder="Exact rule id"
            value={filters.ruleId ?? ""}
            onChange={(v) => set("ruleId", v)}
          />
          <TextFilter
            label="Detected after"
            type="date"
            value={filters.detectedAfter?.slice(0, 10) ?? ""}
            onChange={(v) => set("detectedAfter", v ? new Date(v).toISOString() : "")}
          />
          <TextFilter
            label="Detected before"
            type="date"
            value={filters.detectedBefore?.slice(0, 10) ?? ""}
            onChange={(v) => set("detectedBefore", v ? new Date(v).toISOString() : "")}
          />
        </div>
      )}

      <p className="text-caption">
        The lifecycle filter narrows results, but the API doesn't return a lifecycle value per
        finding — so it isn't shown in the table.
      </p>
    </div>
  );
}

function TextFilter({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
}) {
  const id = `findings-filter-${label.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-label text-text">
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full rounded-md border border-border bg-surface px-3 text-body text-text placeholder:text-muted"
      />
    </div>
  );
}

export type { FindingSeverity, FindingStatus, FindingLifecycleState };
