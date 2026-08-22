import { ChevronDown, ChevronRight, Info } from "lucide-react";
import { useMemo, useState } from "react";

import { EmptyState } from "@/components/ui";
import type { Citation } from "@/lib/api/ai";
import { frameworkLabel } from "@/pages/AICopilot/lib/frameworks";

/**
 * The retrieved sources behind the selected analysis.
 *
 * The numbering is real, not decorative. The service's context assembler
 * builds the prompt's `[1]…[n]` blocks and the `citations[]` array in one
 * loop, in the same order, so citation *i* genuinely is the marker `[i]`
 * the model was shown. That is why numbers are displayed here and why the
 * inline markers in an answer can be read against this list.
 *
 * Ordering is retrieval rank (most relevant first) — a property of the
 * pipeline, stated as ordering and never as a percentage.
 *
 * Each entry shows the framework, the control id, and the two halves of
 * the citation's `reference` field, which the corpus formats as
 * "<source document> · <control title>". Nothing else is shown, because
 * nothing else exists on the wire: no relevance score, no excerpt, no
 * page, no URL, and no source "type" classification.
 */
export function SourcesPanel({ citations }: { citations: Citation[] }) {
  const groups = useMemo(() => groupByFramework(citations), [citations]);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());

  const toggle = (framework: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(framework)) next.delete(framework);
      else next.add(framework);
      return next;
    });

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex items-center gap-2">
        <h2 className="text-card-title text-text">Sources for this analysis</h2>
        {citations.length > 0 && (
          <span className="rounded-full bg-surface-secondary px-2 py-0.5 text-caption font-semibold text-text-secondary">
            {citations.length}
          </span>
        )}
      </div>
      <p className="mt-0.5 text-caption">Grounded in the ComplianceIQ compliance corpus.</p>

      {citations.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            title="No sources"
            description="This analysis returned no citations. Correlation narratives and report drafts carry none by contract."
          />
        </div>
      ) : (
        <div className="mt-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
          {groups.map((group) => {
            const open = !collapsed.has(group.framework);
            return (
              <section key={group.framework}>
                <button
                  type="button"
                  onClick={() => toggle(group.framework)}
                  aria-expanded={open}
                  className="flex w-full items-center gap-1.5 text-left"
                >
                  {open ? (
                    <ChevronDown className="size-4 text-muted" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="size-4 text-muted" aria-hidden="true" />
                  )}
                  <span className="flex-1 text-label font-semibold text-text">
                    {frameworkLabel(group.framework)}
                  </span>
                  <span className="text-caption">{group.entries.length}</span>
                </button>

                {open && (
                  <ul className="mt-2 flex flex-col gap-2">
                    {group.entries.map(({ citation, index }) => {
                      const { document, title } = splitReference(citation.reference);
                      return (
                        <li
                          key={`${citation.control_id}:${index}`}
                          className="flex gap-2.5 rounded-lg border border-border bg-surface p-2.5"
                        >
                          <span
                            aria-label={`Source ${index}`}
                            className="flex size-5 shrink-0 items-center justify-center rounded bg-primary text-[11px] font-semibold text-white"
                          >
                            {index}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-mono text-caption font-semibold text-text">
                              {citation.control_id}
                            </p>
                            {title && <p className="mt-0.5 text-body-secondary">{title}</p>}
                            <p className="mt-0.5 truncate text-caption">{document}</p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}

          <p className="flex items-start gap-2 rounded-lg border border-border bg-surface-secondary/40 p-2.5 text-caption">
            <Info className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden="true" />
            <span>
              Sources are listed in retrieval-relevance order. The numbers match the
              <span className="font-mono"> [n] </span>
              markers the model was shown.
            </span>
          </p>
        </div>
      )}
    </div>
  );
}

interface Group {
  framework: string;
  entries: { citation: Citation; index: number }[];
}

/**
 * Group by framework while preserving each citation's ORIGINAL position
 * as its displayed number. Renumbering per group would break the
 * correspondence with the prompt's markers, which is the one thing that
 * makes the numbering meaningful.
 */
function groupByFramework(citations: Citation[]): Group[] {
  const groups = new Map<string, Group>();
  citations.forEach((citation, i) => {
    const existing = groups.get(citation.framework);
    const entry = { citation, index: i + 1 };
    if (existing) existing.entries.push(entry);
    else groups.set(citation.framework, { framework: citation.framework, entries: [entry] });
  });
  return [...groups.values()];
}

/** The corpus formats `reference` as "<source document> · <title>".
 * A value without the separator is shown whole as the document line. */
function splitReference(reference: string): { document: string; title: string | null } {
  const at = reference.indexOf(" · ");
  if (at === -1) return { document: reference, title: null };
  return { document: reference.slice(0, at), title: reference.slice(at + 3) };
}
