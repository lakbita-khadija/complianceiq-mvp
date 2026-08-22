import { ShieldCheck } from "lucide-react";

import { Skeleton } from "@/components/ui";
import type { ComplianceScoreResource } from "@/lib/api/scores";
import { cn } from "@/lib/utils/cn";

/**
 * Framework tabs, built from whatever `GET /api/v1/scores?scope=framework`
 * actually returns.
 *
 * Nothing is hardcoded: `Rule.framework` is a free string in the domain,
 * so the set of frameworks is whatever the tenant's rule catalog has
 * produced scores for. If only one comes back, one tab renders; if none
 * do, the caller shows an empty state instead.
 */
export function FrameworkSelector({
  frameworks,
  selected,
  onSelect,
  loading,
}: {
  frameworks: ComplianceScoreResource[];
  selected: string | null;
  onSelect: (framework: string) => void;
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="flex gap-3">
        <Skeleton className="h-[62px] w-64" />
        <Skeleton className="h-[62px] w-56" />
      </div>
    );
  }

  if (frameworks.length === 0) return null;

  return (
    <div>
      <p className="mb-1.5 text-caption">Compliance Framework</p>
      <div
        className="flex flex-wrap gap-3"
        role="tablist"
        aria-label="Compliance framework"
      >
        {frameworks.map((fw) => {
          const value = fw.scope_value ?? "";
          const active = value === selected;
          return (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelect(value)}
              className={cn(
                "flex min-w-[200px] items-center gap-2.5 rounded-lg border bg-surface px-4 py-3 text-left transition-colors duration-150",
                active
                  ? "border-primary border-b-2 shadow-sm"
                  : "border-border hover:bg-surface-secondary/60",
              )}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-md",
                  active ? "bg-cyan-soft text-cyan" : "bg-surface-secondary text-text-secondary",
                )}
              >
                <ShieldCheck className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className={cn("block truncate text-body", active ? "font-semibold text-text" : "text-text")}>
                  {value}
                </span>
                <span className="block text-caption">
                  {fw.score == null ? "No score" : `${Math.round(fw.score)}% compliant`}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
