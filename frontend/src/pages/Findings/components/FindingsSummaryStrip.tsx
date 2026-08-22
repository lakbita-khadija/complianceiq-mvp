import { AlertTriangle, Info, ShieldAlert, ShieldQuestion } from "lucide-react";

import { Card, Skeleton } from "@/components/ui";
import type { FindingSeverity } from "@/lib/api/findings";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";
import type { FindingsSummary } from "@/pages/Findings/hooks/useFindingsSummary";
import { cn } from "@/lib/utils/cn";

interface SeverityCardSpec {
  severity: FindingSeverity;
  label: string;
  caption: string;
  icon: typeof AlertTriangle;
  valueClass: string;
  iconClass: string;
}

const SEVERITY_CARDS: SeverityCardSpec[] = [
  {
    severity: "critical",
    label: "Critical",
    caption: "Immediate attention",
    icon: AlertTriangle,
    valueClass: "text-critical",
    iconClass: "bg-critical/10 text-critical",
  },
  {
    severity: "high",
    label: "High",
    caption: "High-priority findings",
    icon: ShieldAlert,
    valueClass: "text-warning",
    iconClass: "bg-warning/10 text-warning",
  },
  {
    severity: "medium",
    label: "Medium",
    caption: "Review required",
    icon: Info,
    valueClass: "text-warning",
    iconClass: "bg-warning/10 text-warning",
  },
  {
    severity: "low",
    label: "Low",
    caption: "Low priority",
    icon: Info,
    valueClass: "text-text-secondary",
    iconClass: "bg-surface-secondary text-text-secondary",
  },
];

export interface FindingsSummaryStripProps {
  summary: AsyncSectionResult<FindingsSummary>;
  activeSeverity?: FindingSeverity;
  onSeverityToggle: (severity: FindingSeverity) => void;
}

/**
 * The reference image's KPI strip, with two honest departures:
 *
 * 1. **No sparklines.** Each card in the reference carries a trend
 *    line; the API exposes no historical series and no period-over-
 *    period delta, so drawing one would be inventing data.
 * 2. **The status summary counts evaluation outcomes, not a lifecycle.**
 *    The reference's donut reads Open / In Progress / Resolved /
 *    Accepted Risk. Those don't exist on `FindingResource`. What does
 *    exist is the rule engine's four-valued outcome, so that is what
 *    the card shows.
 *
 * Cards double as severity filters, which is why they are buttons.
 */
export function FindingsSummaryStrip({
  summary,
  activeSeverity,
  onSeverityToggle,
}: FindingsSummaryStripProps) {
  const { state } = summary;

  // Five across only once there is genuinely room: the drawer takes
  // 420px out of the content column when open, so this waits for 3xl
  // (1440px) rather than xl.
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3 3xl:grid-cols-5">
      {SEVERITY_CARDS.map((card) => {
        const active = activeSeverity === card.severity;
        const Icon = card.icon;
        return (
          <button
            key={card.severity}
            type="button"
            onClick={() => onSeverityToggle(card.severity)}
            aria-pressed={active}
            className={cn(
              "rounded-lg border bg-surface p-4 text-left shadow-sm transition-colors duration-150",
              active ? "border-primary ring-1 ring-primary" : "border-border hover:border-text-secondary",
            )}
          >
            <div className="flex items-start justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">{card.label}</span>
              <span className={cn("flex size-8 items-center justify-center rounded-md", card.iconClass)}>
                <Icon className="size-4" aria-hidden="true" />
              </span>
            </div>
            {state.status === "loading" ? (
              <Skeleton className="mt-3 h-9 w-16" />
            ) : (
              <p
                className={cn("mt-2 text-metric", card.valueClass)}
                aria-label={`${card.label} failing findings: ${countFor(state, card.severity)}`}
              >
                {countFor(state, card.severity)}
              </p>
            )}
            <p className="text-caption mt-1">{card.caption}</p>
          </button>
        );
      })}

      <Card className="col-span-2 p-4 md:col-span-3 3xl:col-span-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted">Status summary</span>
        {state.status === "loading" ? (
          <div className="mt-3 flex flex-col gap-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
          </div>
        ) : (
          <dl className="mt-3 flex flex-col gap-1.5">
            <StatusRow label="Failing" value={statusCount(state, "failing")} dot="bg-critical" />
            <StatusRow label="Passing" value={statusCount(state, "passing")} dot="bg-success" />
            <StatusRow
              label="Inconclusive"
              value={statusCount(state, "inconclusive")}
              dot="bg-muted"
              hint="Unknown or indeterminate — neither is a pass."
            />
            <StatusRow label="Total" value={statusCount(state, "total")} dot="bg-border" />
          </dl>
        )}
      </Card>
    </div>
  );
}

function StatusRow({
  label,
  value,
  dot,
  hint,
}: {
  label: string;
  value: string;
  dot: string;
  hint?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2" title={hint}>
      <dt className="flex items-center gap-2 text-body-secondary">
        <span className={cn("size-2 rounded-full", dot)} aria-hidden="true" />
        {label}
        {hint && <ShieldQuestion className="size-3 text-muted" aria-hidden="true" />}
      </dt>
      <dd className="text-label text-text">{value}</dd>
    </div>
  );
}

type SummaryState = AsyncSectionResult<FindingsSummary>["state"];

/** `empty` genuinely means zero — the tenant has no findings matching
 * the active scope — so `0` is a true answer, not a placeholder. */
function countFor(state: SummaryState, severity: FindingSeverity): string {
  if (state.status === "success") return String(state.data[severity]);
  if (state.status === "empty") return "0";
  return "—";
}

function statusCount(state: SummaryState, key: keyof FindingsSummary): string {
  if (state.status === "success") return String(state.data[key]);
  if (state.status === "empty") return "0";
  return "—";
}
