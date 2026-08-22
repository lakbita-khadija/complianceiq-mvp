import { Check, Copy, FileCode2, GitCompareArrows, Landmark, Lightbulb, Lock, MessageSquareText, Network, ShieldAlert } from "lucide-react";
import { useState } from "react";

import { Badge, SeverityBadge } from "@/components/ui";
import { AnswerBody } from "@/pages/AICopilot/components/AnswerBody";
import { ResultCard } from "@/pages/AICopilot/components/ResultCard";
import { frameworkLabel } from "@/pages/AICopilot/lib/frameworks";
import type { SessionResult } from "@/pages/AICopilot/types";

/**
 * Renders one session result in its capability-specific form.
 *
 * Every field displayed below exists on the wire. Where the reference
 * design showed something the contract does not carry, it is absent
 * rather than approximated — see the notes at each call site.
 */
export function ResultBody({
  result,
  selected,
  onSelect,
  onDismiss,
}: {
  result: SessionResult;
  selected: boolean;
  onSelect: () => void;
  onDismiss: () => void;
}) {
  const shared = { at: result.at, selected, onSelect, onDismiss };

  switch (result.kind) {
    case "answer": {
      const a = result.data;
      return (
        <ResultCard
          {...shared}
          accent="primary"
          icon={<MessageSquareText className="size-4" />}
          kind="Copilot analysis"
          badge={
            a.abstained ? (
              <Badge tone="warning">Abstained</Badge>
            ) : undefined
          }
          sourceCount={a.citations.length}
        >
          <p className="text-body font-medium text-text">{a.question}</p>
          <div className="mt-2">
            {a.abstained ? (
              <div className="rounded-md border border-warning/30 bg-warning/10 p-3">
                <p className="text-label font-semibold text-text">
                  Insufficient grounded coverage
                </p>
                <p className="mt-1 text-body-secondary">
                  The compliance corpus does not contain enough relevant information to answer this
                  reliably, so the Copilot declined rather than guessing.
                </p>
              </div>
            ) : (
              <AnswerBody text={a.answer} />
            )}
          </div>
        </ResultCard>
      );
    }

    case "explanation": {
      const f = result.data;
      return (
        <ResultCard
          {...shared}
          accent="critical"
          icon={<ShieldAlert className="size-4" />}
          kind="Finding analysis"
          badge={<SeverityBadge severity={f.severity} />}
          sourceCount={f.citations.length}
        >
          <p className="text-body font-medium text-text">{f.rule_id}</p>
          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
            <Field label="Finding ID" value={f.id} mono />
            <Field label="Control" value={f.control_id} mono />
            <Field label="Framework" value={frameworkLabel(f.framework)} />
            <Field label="Resource" value={f.resource_id} />
            <Field label="Status" value={f.status === "fail" ? "Failing" : "Passing"} />
          </dl>
          <div className="mt-3">
            <AnswerBody text={f.explanation} />
          </div>
        </ResultCard>
      );
    }

    case "remediation": {
      const p = result.data;
      return (
        <ResultCard
          {...shared}
          accent="warning"
          icon={<FileCode2 className="size-4" />}
          kind="Terraform remediation proposal"
          sourceCount={p.citations.length}
        >
          {/* The service forces `approved` to false on construction and
              exposes no apply path at all. The banner is unconditional
              because the guarantee is unconditional — and there is
              deliberately no Apply / Deploy / Fix action anywhere. */}
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2">
            <Lock className="size-3.5 shrink-0 text-warning" aria-hidden="true" />
            <span className="text-label font-semibold text-text">Proposal only — never applied</span>
            <span className="text-caption">Review before applying in your own change process.</span>
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <div>
              <h4 className="text-label font-semibold text-text">Justification</h4>
              <div className="mt-1.5">
                <AnswerBody text={p.justification} />
              </div>
            </div>
            <CodeBlock code={p.terraform} label="Terraform" />
          </div>
        </ResultCard>
      );
    }

    case "mapping": {
      const m = result.data;
      return (
        <ResultCard
          {...shared}
          accent="cyan"
          icon={<GitCompareArrows className="size-4" />}
          kind="Cross-framework mapping"
          sourceCount={m.citations.length}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-caption">Source control</span>
            <span className="rounded-full bg-cyan-soft px-2 py-0.5 text-caption font-semibold text-cyan">
              {frameworkLabel(m.source_framework)}
            </span>
            <span className="font-mono text-caption text-text">{m.source_control_id}</span>
          </div>

          <div className="mt-2">
            <AnswerBody text={m.summary} />
          </div>

          {m.mappings.length > 0 && (
            <div className="mt-3 overflow-x-auto rounded-md border border-border">
              <table className="w-full min-w-[420px] border-collapse text-left">
                <caption className="sr-only">Equivalent controls in other frameworks</caption>
                <thead>
                  <tr className="border-b border-border bg-surface-secondary/40">
                    <th scope="col" className="px-3 py-2 text-caption font-semibold">Framework</th>
                    <th scope="col" className="px-3 py-2 text-caption font-semibold">Control</th>
                    <th scope="col" className="px-3 py-2 text-caption font-semibold">Reference</th>
                  </tr>
                </thead>
                <tbody>
                  {m.mappings.map((row, i) => (
                    <tr key={`${row.framework}:${row.control_id}:${i}`} className="border-b border-border last:border-0">
                      <td className="px-3 py-2 whitespace-nowrap text-body-secondary">
                        {frameworkLabel(row.framework)}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap font-mono text-caption text-text">
                        {row.control_id}
                      </td>
                      <td className="px-3 py-2 text-body-secondary">{row.reference}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </ResultCard>
      );
    }

    case "financial": {
      const a = result.data;
      return (
        <ResultCard
          {...shared}
          accent="success"
          icon={<Landmark className="size-4" />}
          kind="Financial exposure assessment"
          // The contract has no citations field on this response.
          sourceCount={null}
        >
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <div>
              <p className="text-caption">Estimated exposure range</p>
              {/* A range, never collapsed to one number: the service
                  returns bounds computed from the severity band and a
                  domain multiplier, and a point estimate would imply a
                  precision nobody can defend in an audit. */}
              <p className="mt-1 text-section-title text-text">
                {formatMad(a.min_mad)} <span className="text-muted">–</span> {formatMad(a.max_mad)}
              </p>
              <p className="mt-1 text-caption">
                A planning range, derived from severity and control domain.
              </p>
            </div>
            <div>
              <h4 className="text-label font-semibold text-text">Rationale</h4>
              <div className="mt-1.5">
                <AnswerBody text={a.rationale} />
              </div>
            </div>
            {a.assumptions.length > 0 && (
              <div>
                <h4 className="text-label font-semibold text-text">Assumptions</h4>
                <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-4">
                  {a.assumptions.map((assumption, i) => (
                    <li key={i} className="text-caption">
                      {assumption}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </ResultCard>
      );
    }

    case "correlation":
      return (
        <ResultCard
          {...shared}
          accent="primary"
          icon={<Network className="size-4" />}
          kind="Systemic risk narrative"
          sourceCount={null}
          meta={`${result.findingCount} findings`}
        >
          {/* Prose only. The response is a single `narrative` string —
              no risk objects, no graph — so no diagram is drawn. */}
          <AnswerBody text={result.data.narrative} />
        </ResultCard>
      );

    case "report": {
      const d = result.data;
      return (
        <ResultCard
          {...shared}
          accent="primary"
          icon={<Lightbulb className="size-4" />}
          kind="Executive report draft"
          sourceCount={null}
          meta={`${d.finding_count} findings`}
        >
          <AnswerBody text={d.executive_summary} />
          {Object.keys(d.severity_breakdown).length > 0 && (
            <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
              {Object.entries(d.severity_breakdown).map(([severity, count]) => (
                <div key={severity}>
                  <dt className="text-caption capitalize">{severity}</dt>
                  <dd className="text-section-title text-text">{count}</dd>
                </div>
              ))}
            </dl>
          )}
        </ResultCard>
      );
    }
  }
}

/** Copy is a real, purely client-side capability (the clipboard), which
 * is why it is offered — unlike an "Apply" action, which would need a
 * backend that deliberately does not exist. */
function CodeBlock({ code, label }: { code: string; label: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access can be refused (permissions, insecure origin).
      // The code is on screen and selectable, so this needs no alarm.
    }
  }

  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <h4 className="text-label font-semibold text-text">{label}</h4>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void copy();
          }}
          className="flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 text-caption text-text-secondary transition-colors duration-150 hover:bg-surface-secondary hover:text-text"
        >
          {copied ? (
            <Check className="size-3.5 text-success" aria-hidden="true" />
          ) : (
            <Copy className="size-3.5" aria-hidden="true" />
          )}
          {copied ? "Copied" : "Copy Terraform"}
        </button>
      </div>
      <pre className="max-h-72 overflow-auto rounded-md border border-border bg-[#0F172A] p-3 text-caption text-slate-100">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-caption">{label}</dt>
      <dd className={`truncate text-caption text-text ${mono ? "font-mono" : ""}`}>{value}</dd>
    </div>
  );
}

/** Wire values are decimal STRINGS (serialised Python `Decimal`). Parsed
 * once for display and never used in arithmetic; an unparseable value is
 * shown verbatim rather than as `NaN`. */
function formatMad(value: string): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return `MAD ${value}`;
  if (n >= 1_000_000) return `MAD ${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 1_000) return `MAD ${Math.round(n / 1_000)}K`;
  return `MAD ${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}
