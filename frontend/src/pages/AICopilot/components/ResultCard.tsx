import { CircleCheck, X } from "lucide-react";
import type { ReactNode } from "react";

import { IconButton, Tooltip } from "@/components/ui";
import { formatWhen } from "@/lib/utils/humanize";
import { cn } from "@/lib/utils/cn";

/**
 * The shell every analysis in the investigation feed is rendered in.
 *
 * One shell, one accent per capability, so a security analyst can scan
 * the column and tell an explanation from a remediation proposal from a
 * cost estimate without reading a word.
 *
 * The footer states how many corpus sources the analysis was generated
 * from. It never states a confidence, a score, or a "verified" badge:
 * the service's `citation_verified` flag verifies the retrieved
 * citations against themselves and is true for practically every
 * request, so treating it as a quality signal would be the single most
 * misleading thing this page could do.
 */
export type ResultAccent = "primary" | "critical" | "warning" | "cyan" | "success";

const ACCENT: Record<ResultAccent, { bar: string; tile: string; label: string }> = {
  primary: { bar: "border-l-primary", tile: "bg-cyan-soft text-primary", label: "text-primary" },
  critical: { bar: "border-l-critical", tile: "bg-critical/10 text-critical", label: "text-critical" },
  warning: { bar: "border-l-warning", tile: "bg-warning/10 text-warning", label: "text-warning" },
  cyan: { bar: "border-l-cyan", tile: "bg-cyan-soft text-cyan", label: "text-cyan" },
  success: { bar: "border-l-success", tile: "bg-success/10 text-success", label: "text-success" },
};

export function ResultCard({
  accent,
  icon,
  kind,
  badge,
  sourceCount,
  at,
  meta,
  selected,
  onSelect,
  onDismiss,
  children,
}: {
  accent: ResultAccent;
  icon: ReactNode;
  /** The capability label, e.g. "Copilot analysis". */
  kind: string;
  badge?: ReactNode;
  /** `null` for capabilities whose response carries no citations. */
  sourceCount: number | null;
  at: string;
  /** Extra footer text, e.g. the framework scope a question was run in. */
  meta?: string;
  selected: boolean;
  onSelect: () => void;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const tone = ACCENT[accent];

  return (
    <article
      onClick={onSelect}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "cursor-pointer rounded-lg border border-l-4 bg-surface transition-colors duration-150",
        tone.bar,
        selected ? "border-primary/40 shadow-sm" : "border-border hover:bg-surface-secondary/40",
      )}
    >
      <div className="flex gap-3 p-4">
        <span
          className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", tone.tile)}
          aria-hidden="true"
        >
          {icon}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className={cn("text-xs font-semibold uppercase tracking-wide", tone.label)}>
                {kind}
              </h3>
              {badge}
            </div>
            <IconButton
              icon={<X className="size-3.5" />}
              aria-label={`Remove ${kind.toLowerCase()} from this session`}
              onClick={(e) => {
                e.stopPropagation();
                onDismiss();
              }}
            />
          </div>

          <div className="mt-2">{children}</div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border pt-2.5">
            {sourceCount === null ? (
              <span className="text-caption">No citations returned for this capability</span>
            ) : sourceCount === 0 ? (
              <span className="text-caption">Generated without retrieved sources</span>
            ) : (
              <Tooltip content="The analysis was generated from these corpus sources. That is provenance, not a correctness guarantee.">
                <span className="flex items-center gap-1.5 text-caption">
                  <CircleCheck className="size-3.5 text-success" aria-hidden="true" />
                  Grounded in {sourceCount} {sourceCount === 1 ? "source" : "sources"}
                </span>
              </Tooltip>
            )}
            <span className="text-caption">
              {meta ? `${meta} · ` : ""}
              {formatWhen(at)}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}
