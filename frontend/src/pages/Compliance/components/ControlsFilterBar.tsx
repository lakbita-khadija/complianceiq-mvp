import { Search, X } from "lucide-react";

import { Input, Select } from "@/components/ui";
import type { FindingFilters } from "@/lib/api/findings";

/**
 * The filter workspace.
 *
 * Every dropdown here maps to a parameter `GET /api/v1/findings`
 * genuinely accepts (`status`, `domain`, `severity`, `provider`,
 * `account_id`), so all of them filter server-side across the whole
 * result set rather than just the rows on screen.
 *
 * `status` is the rule engine's four-valued evaluation outcome, which is
 * why the options are Failing / Passing / Unknown / Indeterminate and
 * not the reference's control-level vocabulary. Filtering on a derived
 * control status is impossible server-side: control status is computed
 * from a group of findings, and the API filters individual findings.
 *
 * Search is the one exception and is labelled as such: the findings API
 * has no text-search parameter at all, so it narrows the loaded rows
 * only. This matches the convention already established on Findings.
 */
const STATUS_OPTIONS = [
  { value: "", label: "Any status" },
  { value: "fail", label: "Failing" },
  { value: "pass", label: "Passing" },
  { value: "unknown", label: "Unknown" },
  { value: "indeterminate", label: "Indeterminate" },
];

const SEVERITY_OPTIONS = [
  { value: "", label: "Any severity" },
  { value: "critical", label: "Critical" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

const PROVIDER_OPTIONS = [
  { value: "", label: "Any cloud" },
  { value: "aws", label: "AWS" },
  { value: "azure", label: "Azure" },
];

export interface ControlsFilterBarProps {
  filters: FindingFilters;
  onChange: (next: FindingFilters) => void;
  search: string;
  onSearchChange: (value: string) => void;
  onClearAll: () => void;
  /** Real risk domains present in the loaded data — never a hardcoded
   * list, since `domain` is a free string in the rule catalog. */
  domainOptions: string[];
}

export function ControlsFilterBar({
  filters,
  onChange,
  search,
  onSearchChange,
  onClearAll,
  domainOptions,
}: ControlsFilterBarProps) {
  function set<K extends keyof FindingFilters>(key: K, value: string) {
    onChange({ ...filters, [key]: value === "" ? undefined : (value as FindingFilters[K]) });
  }

  const chips = [
    filters.status && { key: "status", label: `Status: ${labelFor(STATUS_OPTIONS, filters.status)}` },
    filters.domain && { key: "domain", label: `Domain: ${filters.domain}` },
    filters.severity && { key: "severity", label: `Severity: ${labelFor(SEVERITY_OPTIONS, filters.severity)}` },
    filters.provider && { key: "provider", label: `Cloud: ${labelFor(PROVIDER_OPTIONS, filters.provider)}` },
    filters.accountId && { key: "accountId", label: `Account: ${filters.accountId}` },
  ].filter(Boolean) as { key: keyof FindingFilters; label: string }[];

  return (
    <div className="rounded-lg border border-border bg-surface p-3">
      <div className="flex flex-wrap items-end gap-2.5">
        <div className="min-w-[220px] flex-1">
          <Input
            label="Search loaded controls"
            hideLabel
            placeholder="Search controls, domains, findings..."
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            rightAdornment={<Search className="mr-2 size-4 text-muted" aria-hidden="true" />}
          />
        </div>
        <div className="w-40">
          <Select label="Status" options={STATUS_OPTIONS} value={filters.status ?? ""} onChange={(e) => set("status", e.target.value)} />
        </div>
        <div className="w-40">
          <Select
            label="Domain"
            options={[{ value: "", label: "Any domain" }, ...domainOptions.map((d) => ({ value: d, label: d }))]}
            value={filters.domain ?? ""}
            onChange={(e) => set("domain", e.target.value)}
          />
        </div>
        <div className="w-40">
          <Select label="Severity" options={SEVERITY_OPTIONS} value={filters.severity ?? ""} onChange={(e) => set("severity", e.target.value)} />
        </div>
        <div className="w-36">
          <Select label="Cloud" options={PROVIDER_OPTIONS} value={filters.provider ?? ""} onChange={(e) => set("provider", e.target.value)} />
        </div>
      </div>

      {chips.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <span
              key={String(chip.key)}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-secondary px-2.5 py-0.5 text-caption"
            >
              {chip.label}
              <button
                type="button"
                aria-label={`Remove filter ${chip.label}`}
                onClick={() => onChange({ ...filters, [chip.key]: undefined })}
                className="text-muted hover:text-text"
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </span>
          ))}
          <button type="button" onClick={onClearAll} className="text-label text-primary hover:underline">
            Clear all
          </button>
        </div>
      )}
    </div>
  );
}

function labelFor(options: { value: string; label: string }[], value: string): string {
  return options.find((o) => o.value === value)?.label ?? value;
}
