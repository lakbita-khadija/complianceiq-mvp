import { ChevronRight, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { ReactNode } from "react";

import { IconButton, SeverityBadge, StatusBadge } from "@/components/ui";
import { CONTROL_STATUS_PRESENTATION } from "@/lib/compliance/controls";
import type { AggregatedControl } from "@/lib/compliance/controls";
import { formatWhen, humanizeRuleId } from "@/lib/utils/humanize";
import { cn } from "@/lib/utils/cn";
import { ROUTES } from "@/routes/paths";

/**
 * The control investigation panel.
 *
 * Real and shown: status, severity, domain, framework, last evaluated,
 * the evaluation split, every related finding (these ARE the control's
 * findings — the aggregate was built from them, so the relationship is
 * exact rather than inferred), the affected resource ids, and each
 * finding's real `evidence` object.
 *
 * Absent versus the reference, because no endpoint provides them:
 *  - the control **title** ("Use of cryptography")
 *  - the **control objective / description** paragraph
 * Both live only in `domain/compliance/catalog.py`, which is never
 * served over HTTP. A section states this rather than silently dropping
 * it, since a reader of the reference will look for it.
 */
export function ControlDrawer({
  control,
  onClose,
}: {
  control: AggregatedControl;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [showRaw, setShowRaw] = useState(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Focus only. The raw-evidence toggle resets by remount instead: the
  // call site keys this component on the control id, so selecting a
  // different control gives a fresh `useState` rather than needing an
  // effect to write state.
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const presentation = CONTROL_STATUS_PRESENTATION[control.status];
  const evidenceFinding = control.findings.find((f) => f.status === "fail") ?? control.findings[0];
  const evidenceEntries = evidenceFinding ? Object.entries(evidenceFinding.evidence) : [];

  return (
    <>
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0 z-40 bg-text/20 xl:hidden" />
      <aside
        role="dialog"
        aria-modal="false"
        aria-label={`Control details: ${control.controlId}`}
        className={cn(
          "fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col overflow-y-auto border-l border-border bg-surface shadow-lg",
          "xl:static xl:z-auto xl:w-[420px] xl:shrink-0 xl:shadow-none",
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border p-4">
          <div className="min-w-0">
            <h2 className="text-section-title text-text">{control.controlId}</h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <span
                title={presentation.meaning}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-caption font-semibold",
                  presentation.className,
                )}
              >
                <span className={cn("size-1.5 rounded-full", presentation.dotClassName)} aria-hidden="true" />
                {presentation.label}
              </span>
              <span className="text-caption">{control.framework}</span>
            </div>
          </div>
          <IconButton ref={closeRef} icon={<X className="size-4" />} aria-label="Close control details" onClick={onClose} />
        </div>

        <div className="flex flex-col gap-5 p-4">
          <Section title="Control objective">
            <p className="text-body-secondary">
              Control descriptions are not available: the compliance catalog that holds them is not exposed by the API.
            </p>
          </Section>

          <Section title="Evaluation result">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Domain" value={control.domains.join(", ")} />
              <Field label="Severity" value={control.severity ?? "—"} />
              <Field label="Findings" value={String(control.findingCount)} />
              <Field label="Affected resources" value={String(control.resourceIds.length)} />
              <Field label="Last evaluated" value={formatWhen(control.lastEvaluated)} />
            </div>
            <div className="mt-1 grid grid-cols-3 gap-2">
              <Metric label="Failing" value={control.failingCount} tone="text-critical" />
              <Metric label="Passing" value={control.passingCount} tone="text-success" />
              <Metric label="Inconclusive" value={control.inconclusiveCount} tone="text-text-secondary" />
            </div>
          </Section>

          <Section title={`Related findings (${control.findings.length})`}>
            <ul className="flex flex-col gap-2">
              {control.findings.slice(0, 6).map((f) => (
                <li key={f.id}>
                  <Link
                    to={`${ROUTES.findings}?scan_key=${encodeURIComponent(f.scan_key ?? "")}`}
                    className="flex items-start gap-2 rounded-md border border-border p-2.5 transition-colors duration-150 hover:bg-surface-secondary/60"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex items-center gap-1.5">
                        <SeverityBadge severity={f.severity} />
                        <StatusBadge status={f.status} />
                      </div>
                      <p className="truncate text-body text-text">{humanizeRuleId(f.rule_id)}</p>
                      <p className="truncate text-caption">Resource: {f.resource_id}</p>
                    </div>
                    <ChevronRight className="mt-1 size-4 shrink-0 text-muted" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
            {control.findings.length > 6 && (
              <p className="text-caption">and {control.findings.length - 6} more</p>
            )}
          </Section>

          <Section title={`Affected resources (${control.resourceIds.length})`}>
            <ul className="flex flex-col gap-1.5">
              {control.resourceIds.slice(0, 8).map((id) => (
                <li key={id} className="truncate rounded-md border border-border bg-surface-secondary/40 px-2.5 py-1.5 font-mono text-caption">
                  {id}
                </li>
              ))}
            </ul>
            {control.resourceIds.length > 8 && (
              <p className="text-caption">and {control.resourceIds.length - 8} more</p>
            )}
          </Section>

          {evidenceFinding && evidenceEntries.length > 0 && (
            <Section title="Evaluation evidence">
              <p className="text-caption">
                From finding <span className="font-mono">{humanizeRuleId(evidenceFinding.rule_id)}</span>
              </p>
              <dl className="flex flex-col gap-1.5">
                {evidenceEntries.slice(0, 8).map(([key, value]) => (
                  <div key={key} className="flex items-start justify-between gap-4">
                    <dt className="shrink-0 text-caption">{key}</dt>
                    <dd className="min-w-0 break-all text-right text-body-secondary">{renderValue(value)}</dd>
                  </div>
                ))}
              </dl>
              <button
                type="button"
                onClick={() => setShowRaw((v) => !v)}
                className="w-fit text-label text-primary hover:underline"
              >
                {showRaw ? "Hide raw evidence" : "View raw evidence (JSON)"}
              </button>
              {showRaw && (
                <pre className="max-h-64 overflow-auto rounded-md border border-border bg-surface-secondary/40 p-2.5 text-caption">
                  {JSON.stringify(evidenceFinding.evidence, null, 2)}
                </pre>
              )}
            </Section>
          )}
        </div>
      </aside>
    </>
  );
}

function renderValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </section>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-caption">{label}</p>
      <p className="truncate text-body text-text">{value}</p>
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-md border border-border bg-surface-secondary/40 p-2 text-center">
      <p className={cn("text-section-title", tone)}>{value}</p>
      <p className="text-caption">{label}</p>
    </div>
  );
}
