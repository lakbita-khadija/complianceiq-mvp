import { AlertTriangle, ArrowRight, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import type { ReactNode } from "react";

import { DonutChart, IconButton, ScanStatusBadge, Skeleton } from "@/components/ui";
import type { ScanResource } from "@/lib/api/scans";
import { describeRegions, providerLabel } from "@/lib/scans/scope";
import { SCAN_STATUS_PRESENTATION, hasIncompleteCoverage } from "@/lib/scans/status";
import { formatDuration, formatWhen } from "@/lib/utils/humanize";
import { cn } from "@/lib/utils/cn";
import { ROUTES } from "@/routes/paths";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";

const SEVERITIES = [
  { key: "critical_count", label: "Critical", color: "var(--color-critical)", dot: "bg-critical" },
  { key: "high_count", label: "High", color: "var(--color-warning)", dot: "bg-warning" },
  { key: "medium_count", label: "Medium", color: "#fbbf24", dot: "bg-warning/60" },
  { key: "low_count", label: "Low", color: "var(--color-primary)", dot: "bg-primary" },
] as const;

export interface ScanDrawerProps {
  /** The clicked row — rendered immediately so the panel is never blank
   * while the detail request is in flight. */
  summary: ScanResource;
  detail: AsyncSectionResult<ScanResource | null>;
  onClose: () => void;
}

/**
 * The scan investigation panel.
 *
 * What the reference design shows that the backend cannot back, and is
 * therefore absent rather than faked:
 *  - the six-stage execution timeline (Cloud discovery → Resource
 *    collection → …). `ScanResource` carries no stage events and no
 *    per-stage timestamps; only `started_at`, `completed_at` and
 *    `duration_seconds` exist, so a plain execution summary replaces it.
 *  - "Controls evaluated 86 of 153" — there is no controls-evaluated
 *    field, and no denominator for any count.
 *  - a resource-count denominator ("142 of 248").
 *
 * What IS real and therefore shown in full: resource and finding
 * counts, the severity breakdown (`critical_count` … `low_count` are
 * genuine per-scan aggregates), the pass/fail/inconclusive outcome
 * split, and the `errors[]` list — which is the actual evidence behind
 * a `partial` or `failed` scan.
 */
export function ScanDrawer({ summary, detail, onClose }: ScanDrawerProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    closeRef.current?.focus();
  }, [summary.scan_key]);

  const scan = detail.state.status === "success" && detail.state.data ? detail.state.data : summary;
  const loading = detail.state.status === "loading";
  const duration = formatDuration(scan.duration_seconds);
  const regions = describeRegions(scan);
  const severityTotal = SEVERITIES.reduce((sum, s) => sum + scan[s.key], 0);

  return (
    <>
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0 z-40 bg-text/20 xl:hidden" />
      <aside
        role="dialog"
        aria-modal="false"
        aria-label={`Scan details: ${scan.scan_key}`}
        className={cn(
          "fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col overflow-y-auto border-l border-border bg-surface shadow-lg",
          "xl:static xl:z-auto xl:w-[420px] xl:shrink-0 xl:shadow-none",
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border p-4">
          <div className="min-w-0">
            <h2 className="break-all text-card-title text-text">{scan.scan_key}</h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <ScanStatusBadge status={scan.status} />
              <span className="text-caption">
                {providerLabel(scan.provider)}
                {scan.account_id || scan.directory_id ? ` · ${scan.account_id ?? scan.directory_id}` : ""}
              </span>
            </div>
          </div>
          <IconButton ref={closeRef} icon={<X className="size-4" />} aria-label="Close scan details" onClick={onClose} />
        </div>

        <div className="flex flex-col gap-5 p-4">
          <p className="text-body-secondary">{SCAN_STATUS_PRESENTATION[scan.status].meaning}</p>

          <Section title="Execution">
            <Field label="Started" value={formatWhen(scan.started_at)} />
            <Field label="Completed" value={scan.completed_at ? formatWhen(scan.completed_at) : "—"} />
            <Field label="Duration" value={duration ?? "—"} />
            <Field label="Scan ID" value={scan.scan_key} mono />
          </Section>

          <Section title="Scope">
            <Field label="Provider" value={providerLabel(scan.provider)} />
            <Field label="Account" value={scan.account_id ?? "—"} mono />
            {scan.directory_id && <Field label="Directory" value={scan.directory_id} mono />}
            <Field label="Regions" value={regions ?? "All regions"} />
          </Section>

          <Section title="Scan overview">
            {loading ? (
              <Skeleton className="h-16 w-full" />
            ) : (
              <div className="grid grid-cols-3 gap-3">
                <Metric label="Resources" value={String(scan.resource_count)} />
                <Metric label="Findings" value={String(scan.finding_count)} />
                <Metric label="Errors" value={String(scan.error_count)} />
              </div>
            )}
            {/* Named explicitly rather than silently omitted: the
                reference shows it, and a reader deserves to know why it
                is missing. */}
            <p className="text-caption text-muted">
              Controls evaluated is not reported by the scan service.
            </p>
          </Section>

          {severityTotal > 0 && (
            <Section title="Findings by severity">
              <div className="flex items-center gap-5">
                <DonutChart
                  size={112}
                  strokeWidth={14}
                  segments={SEVERITIES.map((s) => ({ label: s.label, value: scan[s.key], color: s.color }))}
                >
                  <div className="text-center">
                    <p className="text-section-title text-text">{scan.finding_count}</p>
                    <p className="text-caption">Total</p>
                  </div>
                </DonutChart>
                <ul className="flex flex-1 flex-col gap-1.5">
                  {SEVERITIES.map((s) => (
                    <li key={s.key} className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 text-body-secondary">
                        <span className={cn("size-2 rounded-full", s.dot)} aria-hidden="true" />
                        {s.label}
                      </span>
                      <span className="text-body font-semibold text-text">{scan[s.key]}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Section>
          )}

          <Section title="Evaluation outcomes">
            <div className="grid grid-cols-3 gap-3">
              <Metric label="Passed" value={String(scan.pass_count)} />
              <Metric label="Failed" value={String(scan.fail_count)} />
              <Metric label="Inconclusive" value={String(scan.indeterminate_count)} />
            </div>
          </Section>

          {scan.errors.length > 0 && (
            <Section title={`Collection errors (${scan.errors.length})`}>
              <ul className="flex flex-col gap-2">
                {scan.errors.map((err, i) => (
                  <li
                    key={`${err.service}-${err.operation}-${i}`}
                    className="rounded-md border border-warning/25 bg-warning/5 p-2.5"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-label text-text">
                          {err.service} · {err.operation}
                        </p>
                        <p className="text-caption break-words">{err.message}</p>
                        <p className="text-caption text-muted">
                          {err.error_code}
                          {err.retryable ? " · retryable" : ""}
                        </p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>

        <div className="mt-auto border-t border-border p-4">
          {hasIncompleteCoverage(scan.status) && (
            <p className="text-caption mb-3 text-warning">
              Coverage is incomplete — anything the unreachable services cover was not verified.
            </p>
          )}
          <p className="text-body text-text">
            {scan.finding_count} {scan.finding_count === 1 ? "finding" : "findings"} detected
          </p>
          {scan.finding_count > 0 && (
            <Link
              to={`${ROUTES.findings}?scan_key=${encodeURIComponent(scan.scan_key)}`}
              className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-md bg-primary text-label font-medium text-white transition-colors duration-150 hover:bg-primary-hover"
            >
              View findings
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          )}
        </div>
      </aside>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </section>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="shrink-0 text-caption">{label}</span>
      <span className={cn("min-w-0 break-all text-right text-body-secondary", mono && "font-mono text-caption")}>
        {value}
      </span>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border bg-surface-secondary/40 p-2.5 text-center">
      <p className="text-section-title text-text">{value}</p>
      <p className="text-caption">{label}</p>
    </div>
  );
}
