import {
  ChevronRight,
  FileCode2,
  GitCompareArrows,
  Landmark,
  Network,
  ScrollText,
  ShieldAlert,
  Target,
} from "lucide-react";
import type { ReactNode } from "react";

import { SeverityBadge } from "@/components/ui";
import type { AiFindingContract } from "@/lib/api/ai";
import { humanizeRuleId } from "@/lib/utils/humanize";

/**
 * The capability launcher.
 *
 * What it offers depends on whether a finding is in context, because
 * that is what the backend contract depends on:
 *
 *  - No finding → the corpus-only capability, `POST /ai/ask`, offered as
 *    starter questions. There is no suggested-questions endpoint, so
 *    these are static UI copy — each written against subject matter the
 *    bundled corpus genuinely covers (framework control requirements),
 *    never against the tenant's own posture, which `/ai/ask` cannot see.
 *
 *  - A finding in context → the four endpoints that genuinely accept a
 *    finding, plus the two multi-finding capabilities.
 *
 * Nothing here is offered for a scan, a resource, a risk or an attack
 * path: no AI endpoint accepts any of them.
 */
export type FindingAction = "explain" | "remediate" | "map" | "financial";

const STARTERS = [
  "How should encryption at rest be implemented for production databases under ISO 27001?",
  "What does NIST CSF require for identity and credential management?",
  "Which controls govern network segmentation in cloud environments?",
  "What logging and traceability obligations apply under DNSSI?",
];

export function ActionsCard({
  finding,
  onAsk,
  onFindingAction,
  onPickFinding,
  onCorrelate,
  onReport,
  selectionCount,
  busy,
}: {
  finding: AiFindingContract | null;
  onAsk: (question: string) => void;
  onFindingAction: (action: FindingAction) => void;
  onPickFinding: () => void;
  onCorrelate: () => void;
  onReport: () => void;
  selectionCount: number;
  busy: boolean;
}) {
  return (
    <section className="flex flex-col rounded-lg border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-card-title text-text">
          {finding ? "Investigate this finding" : "Explore compliance intelligence"}
        </h2>
        <button
          type="button"
          onClick={onPickFinding}
          className="flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1 text-caption text-text-secondary transition-colors duration-150 hover:bg-surface-secondary hover:text-text"
        >
          <Target className="size-3.5" aria-hidden="true" />
          {finding ? "Change finding" : "Select findings"}
        </button>
      </div>

      {finding && (
        <div className="mt-3 rounded-md border border-border bg-surface-secondary/40 p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={finding.severity} />
            <span className="font-mono text-caption text-text">{finding.control_id}</span>
            <span className="text-caption">{finding.framework}</span>
          </div>
          <p className="mt-1 truncate text-body text-text">{humanizeRuleId(finding.rule_id)}</p>
          <p className="truncate text-caption">{finding.resource_id}</p>
        </div>
      )}

      <ul className="mt-3 flex flex-col gap-2">
        {finding ? (
          <>
            <Action
              icon={<ShieldAlert className="size-4" />}
              label="Explain this finding"
              onClick={() => onFindingAction("explain")}
              busy={busy}
            />
            <Action
              icon={<FileCode2 className="size-4" />}
              label="Propose a Terraform remediation"
              onClick={() => onFindingAction("remediate")}
              busy={busy}
            />
            <Action
              icon={<GitCompareArrows className="size-4" />}
              label="Map this control across frameworks"
              onClick={() => onFindingAction("map")}
              busy={busy}
            />
            <Action
              icon={<Landmark className="size-4" />}
              label="Estimate financial exposure"
              onClick={() => onFindingAction("financial")}
              busy={busy}
            />
          </>
        ) : (
          STARTERS.map((s) => (
            <Action key={s} icon={<ScrollText className="size-4" />} label={s} onClick={() => onAsk(s)} busy={busy} />
          ))
        )}
      </ul>

      {selectionCount >= 1 && (
        <div className="mt-3 border-t border-border pt-3">
          <p className="text-caption">
            {selectionCount} {selectionCount === 1 ? "finding" : "findings"} selected
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            <Action
              icon={<Network className="size-4" />}
              label={
                selectionCount >= 2
                  ? "Correlate as one systemic risk"
                  : "Correlate — select at least two findings"
              }
              onClick={onCorrelate}
              busy={busy || selectionCount < 2}
            />
            <Action
              icon={<ScrollText className="size-4" />}
              label="Draft an executive report"
              onClick={onReport}
              busy={busy}
            />
          </ul>
        </div>
      )}
    </section>
  );
}

function Action({
  icon,
  label,
  onClick,
  busy,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  busy: boolean;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        className="flex w-full items-center gap-2.5 rounded-md border border-border bg-surface px-3 py-2 text-left transition-colors duration-150 hover:border-primary/40 hover:bg-surface-secondary/60 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-cyan-soft text-primary">
          {icon}
        </span>
        <span className="min-w-0 flex-1 text-body-secondary">{label}</span>
        <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
      </button>
    </li>
  );
}
