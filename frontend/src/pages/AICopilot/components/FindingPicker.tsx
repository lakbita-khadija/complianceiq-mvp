import { AlertTriangle, RefreshCw } from "lucide-react";

import { EmptyState, ErrorState, SeverityBadge, Skeleton, Tooltip } from "@/components/ui";
import type { AiFindingContract } from "@/lib/api/ai";
import { humanizeRuleId } from "@/lib/utils/humanize";
import { cn } from "@/lib/utils/cn";
import type { AiFindingsState } from "@/pages/AICopilot/hooks/useAiFindings";

/**
 * The findings the AI Service can actually be given.
 *
 * These come from Core's `/findings/ai-contract` projection, not
 * `/findings`. That matters and is stated on screen: the projection
 * OMITS inconclusive findings, because the AI contract's status is
 * two-valued and the boundary refuses to turn "the scanner reached no
 * verdict" into a pass or a fail. A page that silently showed fewer rows
 * than Findings does would look like a bug; saying why is the honest
 * alternative.
 */
export function FindingPicker({
  state,
  selectedIds,
  onToggle,
  onRetry,
}: {
  state: AiFindingsState;
  selectedIds: Set<string>;
  onToggle: (finding: AiFindingContract) => void;
  onRetry: () => void;
}) {
  if (state.status === "loading") {
    return (
      <div className="flex flex-col gap-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <ErrorState
        title="Unable to load findings"
        description={state.message}
        action={
          <button type="button" onClick={onRetry} className="text-label text-primary hover:underline">
            Retry
          </button>
        }
      />
    );
  }

  if (state.status === "empty") {
    return (
      <EmptyState
        title="No findings available for AI analysis"
        description="Findings with an unresolved verdict cannot be sent to the AI Service, and no conclusive findings were returned for this tenant."
      />
    );
  }

  const { findings, omitted } = state;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-caption">
          {findings.length} {findings.length === 1 ? "finding" : "findings"} available
        </p>
        <button
          type="button"
          onClick={onRetry}
          aria-label="Reload findings"
          className="flex items-center gap-1.5 text-caption text-text-secondary hover:text-text"
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          Reload
        </button>
      </div>

      {omitted > 0 && (
        <Tooltip content="The AI contract's status is pass/fail only, so a finding the scanner could not decide has no verdict to send.">
          <p className="flex items-start gap-1.5 rounded-md border border-border bg-surface-secondary/40 px-2.5 py-2 text-caption">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden="true" />
            <span>
              {omitted} inconclusive {omitted === 1 ? "finding is" : "findings are"} excluded — they
              carry no pass/fail verdict. See them on Findings.
            </span>
          </p>
        </Tooltip>
      )}

      <ul className="flex max-h-[420px] flex-col gap-2 overflow-y-auto">
        {findings.map((f) => {
          const selected = selectedIds.has(f.id);
          return (
            <li key={f.id}>
              <button
                type="button"
                onClick={() => onToggle(f)}
                aria-pressed={selected}
                className={cn(
                  "flex w-full flex-col gap-1.5 rounded-lg border p-3 text-left transition-colors duration-150",
                  selected
                    ? "border-primary/50 bg-cyan-soft/40"
                    : "border-border bg-surface hover:bg-surface-secondary/60",
                )}
              >
                <span className="flex flex-wrap items-center gap-1.5">
                  <SeverityBadge severity={f.severity} />
                  <span className="font-mono text-caption text-text">{f.control_id}</span>
                  <span className="text-caption">{f.framework}</span>
                </span>
                <span className="truncate text-body text-text">{humanizeRuleId(f.rule_id)}</span>
                <span className="truncate text-caption">Resource: {f.resource_id}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
