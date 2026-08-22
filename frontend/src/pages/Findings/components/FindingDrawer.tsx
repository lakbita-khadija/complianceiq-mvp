import { Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { ErrorState, IconButton, SeverityBadge, Skeleton, StatusBadge, Tooltip } from "@/components/ui";
import { isAiConfigured } from "@/lib/api/ai";
import type { FindingResource } from "@/lib/api/findings";
import { STATUS_PRESENTATION, isInconclusive } from "@/lib/findings/status";
import { formatTimestamp, humanizeRuleId } from "@/lib/utils/humanize";
import { cn } from "@/lib/utils/cn";
import { ROUTES } from "@/routes/paths";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";

type Tab = "overview" | "evidence" | "context";

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "evidence", label: "Evidence" },
  { id: "context", label: "Graph context" },
];

export interface FindingDrawerProps {
  /** The row that was clicked — shown immediately so the drawer has
   * content while the detail request is still in flight. */
  summary: FindingResource;
  detail: AsyncSectionResult<FindingResource | null>;
  onClose: () => void;
}

/**
 * The investigation panel.
 *
 * Everything the reference image shows that the API cannot back is
 * absent rather than faked — no remediation guide (no such field or
 * endpoint), no "Mark as In Progress" (every finding route is a GET),
 * no per-finding lifecycle badge (not returned), no multi-framework
 * compliance list (a finding carries exactly one framework/control
 * pair), and a risk score that renders `—` when `risk` is null, which
 * it usually is today.
 */
export function FindingDrawer({ summary, detail, onClose }: FindingDrawerProps) {
  const [tab, setTab] = useState<Tab>("overview");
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
  }, [summary.id]);

  // Prefer the detail response (it alone carries `graph_context`), but
  // fall back to the row so the panel is never blank.
  const finding = detail.state.status === "success" && detail.state.data ? detail.state.data : summary;
  const loadingDetail = detail.state.status === "loading";

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-text/20 xl:hidden"
      />
      <aside
        role="dialog"
        aria-modal="false"
        aria-label={`Finding details: ${humanizeRuleId(finding.rule_id)}`}
        className={cn(
          "fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col overflow-y-auto border-l border-border bg-surface shadow-lg",
          "xl:static xl:z-auto xl:w-[420px] xl:shrink-0 xl:shadow-none",
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border p-4">
          <div className="min-w-0">
            <div className="mb-1.5 flex items-center gap-2">
              <SeverityBadge severity={finding.severity} />
              <StatusBadge status={finding.status} />
            </div>
            <h2 className="text-card-title text-text">{humanizeRuleId(finding.rule_id)}</h2>
            <p className="text-caption break-all">{finding.rule_id}</p>
          </div>
          <IconButton ref={closeRef} icon={<X className="size-4" />} aria-label="Close details" onClick={onClose} />
        </div>

        <AiHandoff finding={finding} />

        <div className="flex border-b border-border" role="tablist" aria-label="Finding detail sections">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "flex-1 px-3 py-2.5 text-label transition-colors duration-150",
                tab === t.id
                  ? "border-b-2 border-primary text-primary"
                  : "text-text-secondary hover:text-text",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 p-4">
          {detail.state.status === "error" ? (
            <ErrorState
              title="Couldn't load full details"
              description={detail.state.message}
              action={
                <button type="button" onClick={detail.retry} className="text-label text-primary hover:underline">
                  Retry
                </button>
              }
            />
          ) : tab === "overview" ? (
            <OverviewTab finding={finding} />
          ) : tab === "evidence" ? (
            <EvidenceTab finding={finding} />
          ) : (
            <ContextTab finding={finding} loading={loadingDetail} />
          )}
        </div>
      </aside>
    </>
  );
}

function OverviewTab({ finding }: { finding: FindingResource }) {
  const presentation = STATUS_PRESENTATION[finding.status];

  return (
    <div className="flex flex-col gap-5">
      <section>
        <h3 className="text-label mb-2 text-text">What this means</h3>
        <p className="text-body-secondary">{presentation.meaning}</p>
        {presentation.action && (
          <p className="text-body-secondary mt-2">
            <span className="font-medium text-text">Next step: </span>
            {presentation.action}
          </p>
        )}
        {isInconclusive(finding.status) && (
          <p className="text-caption mt-2">
            Raw status: <code className="rounded bg-surface-secondary px-1">{finding.status}</code>
          </p>
        )}
      </section>

      <section>
        <h3 className="text-label mb-2 text-text">Affected resource</h3>
        <dl className="rounded-lg border border-border bg-surface-secondary/40 p-3">
          <Field label="Resource ID" value={finding.resource_id} mono />
          <Field label="Risk domain" value={finding.domain} />
          <Field label="Account" value={finding.account_id} mono />
          <Field label="Region" value={finding.region} />
        </dl>
      </section>

      <section>
        <h3 className="text-label mb-2 text-text">Compliance</h3>
        <dl className="rounded-lg border border-border bg-surface-secondary/40 p-3">
          {/* One framework and one control per finding — the API models
              exactly one pair, not a list. */}
          <Field label="Framework" value={finding.framework} />
          <Field label="Control" value={finding.control_id} />
        </dl>
      </section>

      <section>
        <h3 className="text-label mb-2 text-text">Scoring</h3>
        <dl className="rounded-lg border border-border bg-surface-secondary/40 p-3">
          {/* Both are nullable and frequently null in practice — shown
              as an em dash rather than a fabricated number. */}
          <Field label="Risk score" value={finding.risk === null ? null : String(finding.risk)} />
          <Field
            label="Confidence"
            value={finding.confidence === null ? null : String(finding.confidence)}
          />
        </dl>
      </section>

      <section>
        <h3 className="text-label mb-2 text-text">Detection</h3>
        <dl className="rounded-lg border border-border bg-surface-secondary/40 p-3">
          {/* A single timestamp — the API has no first-seen/last-updated
              split to render. */}
          <Field label="Detected" value={formatTimestamp(finding.detected_at)} />
          <Field label="Exact time" value={new Date(finding.detected_at).toLocaleString()} />
          <Field label="Scan" value={finding.scan_key} mono />
          <Field label="Logical ID" value={finding.logical_finding_id} mono />
        </dl>
      </section>
    </div>
  );
}

function EvidenceTab({ finding }: { finding: FindingResource }) {
  const entries = Object.entries(finding.evidence ?? {});
  if (entries.length === 0) {
    return <p className="text-body-secondary">No evidence recorded for this finding.</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-caption">
        The facts the rule engine collected. Secret-shaped values are redacted server-side.
      </p>
      <dl className="rounded-lg border border-border bg-surface-secondary/40 p-3">
        {entries.map(([key, value]) => (
          <Field key={key} label={key} value={formatValue(value)} mono />
        ))}
      </dl>
    </div>
  );
}

function ContextTab({ finding, loading }: { finding: FindingResource; loading: boolean }) {
  if (loading) {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <RelatedList
        title="Related resources"
        description="Neighbours whose state contributed to this conclusion."
        items={finding.related_resources}
      />
      <RelatedList
        title="Indeterminate resources"
        description="Neighbours whose contribution could NOT be determined — a data gap, not a confirmed relationship."
        items={finding.indeterminate_resources}
      />
      <RelatedList
        title="Attack paths"
        description="Paths this resource lies on. Referenced by id; full chains live under Risk & Attack Paths."
        items={finding.related_attack_path_ids}
      />

      <section>
        <h3 className="text-label mb-1 text-text">Graph context</h3>
        {finding.graph_context ? (
          <pre className="max-h-64 overflow-auto rounded-lg border border-border bg-surface-secondary/40 p-3 text-caption">
            {JSON.stringify(finding.graph_context, null, 2)}
          </pre>
        ) : (
          <p className="text-body-secondary">
            No graph context recorded — this rule didn't traverse the resource graph.
          </p>
        )}
      </section>
    </div>
  );
}

function RelatedList({
  title,
  description,
  items,
}: {
  title: string;
  description: string;
  items: string[];
}) {
  return (
    <section>
      <h3 className="text-label mb-1 text-text">
        {title} <span className="text-muted">({items.length})</span>
      </h3>
      <p className="text-caption mb-2">{description}</p>
      {items.length === 0 ? (
        <p className="text-body-secondary">None.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {items.map((item) => (
            <li
              key={item}
              className="truncate rounded border border-border bg-surface-secondary/40 px-2 py-1 font-mono text-caption"
              title={item}
            >
              {item}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Field({ label, value, mono }: { label: string; value: string | null; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-border py-1.5 last:border-0">
      <dt className="text-caption shrink-0">{label}</dt>
      <dd
        className={cn("min-w-0 break-all text-right text-body-secondary", mono && "font-mono text-caption")}
        title={value ?? undefined}
      >
        {value ?? <span className="text-muted">—</span>}
      </dd>
    </div>
  );
}

function formatValue(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/**
 * The Findings → AI Copilot handoff.
 *
 * Only the id travels, in the URL. The Copilot resolves it through
 * Core's `/findings/{id}/ai-contract` projection rather than receiving a
 * client-side translation of this richer resource — that endpoint is the
 * only thing that can decide whether a finding is representable in the
 * AI Service's stricter contract at all.
 *
 * An inconclusive finding is disabled here rather than allowed to fail
 * later: the AI contract's status is `pass`/`fail`, so `unknown` and
 * `indeterminate` have no verdict to send, and the endpoint answers 409.
 * Saying so at the button is more useful than an error after a click.
 *
 * Rendered at all only when an AI Service is configured — the deployment
 * may not have one, and a dead link would be worse than no link.
 */
function AiHandoff({ finding }: { finding: FindingResource }) {
  if (!isAiConfigured()) return null;

  const blocked = isInconclusive(finding.status);

  if (blocked) {
    return (
      <div className="border-b border-border p-4">
        <Tooltip content="The AI contract's status is pass/fail only, so a finding with no verdict cannot be sent.">
          <p className="text-caption">
            AI analysis is unavailable for inconclusive findings.
          </p>
        </Tooltip>
      </div>
    );
  }

  return (
    <div className="border-b border-border p-4">
      <Link
        to={`${ROUTES.ai}?finding_id=${encodeURIComponent(finding.id)}`}
        className="flex h-9 w-fit items-center gap-2 rounded-md bg-primary px-3 text-label font-semibold text-white transition-colors duration-150 hover:bg-primary-hover"
      >
        <Sparkles className="size-4" aria-hidden="true" />
        Analyse with AI Copilot
      </Link>
      <p className="mt-1.5 text-caption">
        Explain, propose a remediation, map across frameworks, or estimate exposure.
      </p>
    </div>
  );
}
