import type { FindingResource, FindingSeverity } from "@/lib/api/findings";

/**
 * Control-level compliance, derived from findings.
 *
 * WHY DERIVED: the backend exposes **no controls endpoint**. Only seven
 * routers exist (meta, auth, findings, scores, scans, attack-paths,
 * resources) and none of them serves the compliance catalog. The
 * catalog itself (`domain/compliance/catalog.py`) holds control ids,
 * titles and framework mappings, but it is consumed only by
 * `application/compliance/catalog_reports.py` to generate markdown
 * documentation, and is never reachable over HTTP.
 *
 * What IS reachable: every `FindingResource` carries a real
 * `framework`, `control_id`, `domain`, `severity`, `status`,
 * `resource_id` and `detected_at`. Grouping those by `control_id` is a
 * faithful aggregation of real values, not an invention.
 *
 * THE LIMIT THIS IMPOSES, which the UI states rather than hides: only
 * controls that produced at least one finding can appear. A control the
 * framework defines but that was never evaluated is invisible here,
 * because nothing in the API can enumerate it. That is why there is no
 * "Not evaluated" bucket and no "N of M controls" denominator anywhere
 * on the page.
 */
export type ControlStatus = "compliant" | "non_compliant" | "inconclusive";

export interface AggregatedControl {
  controlId: string;
  framework: string;
  /** Risk domains this control's findings touch. Usually one; kept as a
   * list because nothing in the contract guarantees that. */
  domains: string[];
  status: ControlStatus;
  /** Highest severity among the FAILING findings, since the severity of
   * a passing check is not a risk. `null` when nothing is failing. */
  severity: FindingSeverity | null;
  findingCount: number;
  failingCount: number;
  passingCount: number;
  inconclusiveCount: number;
  /** Distinct `resource_id`s across this control's findings. */
  resourceIds: string[];
  /** Most recent real `detected_at` across this control's findings. */
  lastEvaluated: string;
  findings: FindingResource[];
}

const SEVERITY_RANK: Record<FindingSeverity, number> = { critical: 4, high: 3, medium: 2, low: 1 };

/** Mirrors the domain's own semantics: neither `unknown` nor
 * `indeterminate` is a pass, and a single failure makes a control
 * non-compliant regardless of how many checks passed. */
function deriveStatus(failing: number, inconclusive: number, passing: number): ControlStatus {
  if (failing > 0) return "non_compliant";
  if (inconclusive > 0) return "inconclusive";
  return passing > 0 ? "compliant" : "inconclusive";
}

export function aggregateControls(findings: FindingResource[]): AggregatedControl[] {
  const byControl = new Map<string, FindingResource[]>();
  for (const f of findings) {
    const key = `${f.framework} ${f.control_id}`;
    const list = byControl.get(key);
    if (list) list.push(f);
    else byControl.set(key, [f]);
  }

  const controls: AggregatedControl[] = [];
  for (const group of byControl.values()) {
    const first = group[0]!;
    const failing = group.filter((f) => f.status === "fail");
    const passing = group.filter((f) => f.status === "pass");
    const inconclusive = group.filter((f) => f.status === "unknown" || f.status === "indeterminate");

    const severity = failing.reduce<FindingSeverity | null>((worst, f) => {
      if (!worst) return f.severity;
      return SEVERITY_RANK[f.severity] > SEVERITY_RANK[worst] ? f.severity : worst;
    }, null);

    controls.push({
      controlId: first.control_id,
      framework: first.framework,
      domains: [...new Set(group.map((f) => f.domain))].sort(),
      status: deriveStatus(failing.length, inconclusive.length, passing.length),
      severity,
      findingCount: group.length,
      failingCount: failing.length,
      passingCount: passing.length,
      inconclusiveCount: inconclusive.length,
      resourceIds: [...new Set(group.map((f) => f.resource_id))].sort(),
      lastEvaluated: group.reduce(
        (latest, f) => (f.detected_at > latest ? f.detected_at : latest),
        first.detected_at,
      ),
      findings: group,
    });
  }
  return controls;
}

const STATUS_ORDER: Record<ControlStatus, number> = { non_compliant: 0, inconclusive: 1, compliant: 2 };

/** Risk-first ordering: non-compliant, then inconclusive, then
 * compliant; within a status by severity, then control id for
 * stability. Sorting is client-side over the aggregate because controls
 * are not a server-side collection. */
export function sortControls(controls: AggregatedControl[]): AggregatedControl[] {
  return [...controls].sort((a, b) => {
    const byStatus = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    if (byStatus !== 0) return byStatus;
    const bySeverity =
      (b.severity ? SEVERITY_RANK[b.severity] : 0) - (a.severity ? SEVERITY_RANK[a.severity] : 0);
    if (bySeverity !== 0) return bySeverity;
    return a.controlId.localeCompare(b.controlId, undefined, { numeric: true });
  });
}

export interface ControlStatusPresentation {
  label: string;
  meaning: string;
  className: string;
  dotClassName: string;
}

export const CONTROL_STATUS_PRESENTATION: Record<ControlStatus, ControlStatusPresentation> = {
  compliant: {
    label: "Compliant",
    meaning: "Every evaluated check for this control passed.",
    className: "bg-success/10 text-success border border-success/20",
    dotClassName: "bg-success",
  },
  non_compliant: {
    label: "Non-compliant",
    meaning: "At least one check for this control failed.",
    className: "bg-critical/10 text-critical border border-critical/20",
    dotClassName: "bg-critical",
  },
  inconclusive: {
    label: "Inconclusive",
    meaning:
      "No check failed, but at least one could not be evaluated: insufficient evidence, or an unresolved dependency. Not a pass.",
    className: "bg-surface-secondary text-text-secondary border border-border",
    dotClassName: "bg-muted",
  },
};
