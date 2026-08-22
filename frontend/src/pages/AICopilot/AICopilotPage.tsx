import { AlertTriangle, Loader2, PanelRightClose, PanelRightOpen, ServerOff, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { PageContainer } from "@/components/layout";
import { EmptyState, ErrorState, Modal } from "@/components/ui";
import {
  askCopilot,
  assessFinancialRisk,
  correlateFindings,
  draftReport,
  enrichFindings,
  isAiConfigured,
  mapControl,
  remediateFinding,
} from "@/lib/api/ai";
import type { AiFindingContract, AiFramework } from "@/lib/api/ai";
import { getFindingAiContract } from "@/lib/api/findings";
import { cn } from "@/lib/utils/cn";
import { ActionsCard } from "@/pages/AICopilot/components/ActionsCard";
import type { FindingAction } from "@/pages/AICopilot/components/ActionsCard";
import { AskCard } from "@/pages/AICopilot/components/AskCard";
import { FindingPicker } from "@/pages/AICopilot/components/FindingPicker";
import { ResultBody } from "@/pages/AICopilot/components/ResultBody";
import { SourcesPanel } from "@/pages/AICopilot/components/SourcesPanel";
import { useAiFindings } from "@/pages/AICopilot/hooks/useAiFindings";
import { useAiTask } from "@/pages/AICopilot/hooks/useAiTask";
import { citationsOf, makeResultId } from "@/pages/AICopilot/types";
import type { SessionResult, SessionResultPayload } from "@/pages/AICopilot/types";

/**
 * The AI Copilot workspace.
 *
 * A security-intelligence console, not a chat window: a composer, a
 * capability launcher, an investigation feed of typed analysis cards,
 * and a sources panel that exposes the retrieval behind whichever card
 * is selected.
 *
 * Present because the AI Service genuinely supports it: grounded Q&A
 * over the framework corpus, per-finding explanation / remediation /
 * cross-framework mapping / financial exposure, multi-finding
 * correlation, and executive report drafting.
 *
 * Absent because no endpoint backs it: posture explanation (the service
 * never reads `/scores`), scan, resource and attack-path analysis,
 * persistent conversation history, and streaming. The feed is React
 * state for this session only and is labelled as such.
 */
export function AICopilotPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const configured = isAiConfigured();

  const [results, setResults] = useState<SessionResult[]>([]);
  const [selectedResultId, setSelectedResultId] = useState<string | null>(null);
  const [selectedFindings, setSelectedFindings] = useState<AiFindingContract[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  /** Set when a deep-linked finding cannot be represented in the AI
   * contract. Shown verbatim as the reason, never swallowed. */
  const [deepLinkIssue, setDeepLinkIssue] = useState<string | null>(null);

  const findings = useAiFindings();

  const push = useCallback((result: SessionResultPayload) => {
    const full: SessionResult = { ...result, id: makeResultId(), at: new Date().toISOString() };
    setResults((current) => [full, ...current]);
    setSelectedResultId(full.id);
  }, []);

  const ask = useAiTask<[string, AiFramework | null], void>(async (question, framework, signal) => {
    push({ kind: "answer", data: await askCopilot(question, framework, signal) });
  });

  const explain = useAiTask<[AiFindingContract], void>(async (finding, signal) => {
    const [enriched] = await enrichFindings([finding], signal);
    if (enriched) push({ kind: "explanation", data: enriched });
  });

  const remediate = useAiTask<[AiFindingContract], void>(async (finding, signal) => {
    push({ kind: "remediation", data: await remediateFinding(finding, signal) });
  });

  const map = useAiTask<[AiFindingContract], void>(async (finding, signal) => {
    push({ kind: "mapping", data: await mapControl(finding, signal) });
  });

  const financial = useAiTask<[AiFindingContract], void>(async (finding, signal) => {
    push({ kind: "financial", data: await assessFinancialRisk(finding, signal) });
  });

  const correlate = useAiTask<[AiFindingContract[]], void>(async (selected, signal) => {
    push({
      kind: "correlation",
      data: await correlateFindings(selected, signal),
      findingCount: selected.length,
    });
  });

  const report = useAiTask<[AiFindingContract[]], void>(async (selected, signal) => {
    // `/ai/report` takes ENRICHED findings, so enrichment is a required
    // first leg of this call, not an optimisation.
    const enriched = await enrichFindings(selected, signal);
    push({ kind: "report", data: await draftReport(enriched, signal) });
  });

  const tasks = useMemo(
    () => [ask, explain, remediate, map, financial, correlate, report],
    [ask, explain, remediate, map, financial, correlate, report],
  );
  const running = tasks.find((t) => t.state.status === "running") ?? null;
  const failed = tasks.find((t) => t.state.status === "error") ?? null;
  const unconfigured = tasks.some((t) => t.state.status === "unconfigured");

  // The contextual entry point from the Findings drawer. The id is
  // resolved through Core's ai-contract projection rather than trusting
  // a client-side translation of a richer finding: only that endpoint
  // can say whether the finding is representable at all.
  const deepLinkId = searchParams.get("finding_id");
  useEffect(() => {
    if (!deepLinkId) return;
    const controller = new AbortController();

    getFindingAiContract(deepLinkId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.kind === "ok") {
          setSelectedFindings([result.finding]);
          setDeepLinkIssue(null);
        } else if (result.kind === "not_found") {
          setDeepLinkIssue("That finding no longer exists, or it belongs to another tenant.");
        } else {
          setDeepLinkIssue(result.message);
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setDeepLinkIssue("We couldn't load that finding for AI analysis.");
      })
      .finally(() => {
        if (controller.signal.aborted) return;
        // Consume the parameter so a reload or a later selection isn't
        // overridden by a stale deep link.
        setSearchParams({}, { replace: true });
      });

    return () => controller.abort();
  }, [deepLinkId, setSearchParams]);

  const subject = selectedFindings.length > 0 ? selectedFindings[selectedFindings.length - 1] : null;

  const runFindingAction = useCallback(
    (action: FindingAction) => {
      if (!subject) return;
      if (action === "explain") explain.run(subject);
      if (action === "remediate") remediate.run(subject);
      if (action === "map") map.run(subject);
      if (action === "financial") financial.run(subject);
    },
    [subject, explain, remediate, map, financial],
  );

  const toggleFinding = useCallback((finding: AiFindingContract) => {
    setSelectedFindings((current) =>
      current.some((f) => f.id === finding.id)
        ? current.filter((f) => f.id !== finding.id)
        : [...current, finding],
    );
  }, []);

  const selectedIds = useMemo(
    () => new Set(selectedFindings.map((f) => f.id)),
    [selectedFindings],
  );

  const selectedResult =
    results.find((r) => r.id === selectedResultId) ?? results[0] ?? null;
  const citations = selectedResult ? citationsOf(selectedResult) : [];

  if (!configured) {
    return (
      <PageContainer className="flex flex-col gap-5">
        <PageHeader />
        <div className="rounded-lg border border-border bg-surface p-6">
          <EmptyState
            icon={<ServerOff className="size-5" aria-hidden="true" />}
            title="AI Service not configured"
            description="No AI Service origin is set for this deployment, so security intelligence is unavailable. An administrator configures it alongside the Core API; the rest of ComplianceIQ is unaffected."
          />
        </div>
      </PageContainer>
    );
  }

  return (
    <div className="flex h-full min-h-0">
      <PageContainer className="flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <PageHeader />
          <button
            type="button"
            onClick={() => setSourcesOpen((v) => !v)}
            aria-expanded={sourcesOpen}
            className="flex h-9 items-center gap-2 rounded-md border border-border bg-surface px-3 text-label text-text-secondary transition-colors duration-150 hover:bg-surface-secondary hover:text-text xl:hidden"
          >
            {sourcesOpen ? (
              <PanelRightClose className="size-4" aria-hidden="true" />
            ) : (
              <PanelRightOpen className="size-4" aria-hidden="true" />
            )}
            Sources
          </button>
        </div>

        {deepLinkIssue && (
          <div className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/10 p-3">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-label font-semibold text-text">
                This finding cannot be analysed by the AI Service
              </p>
              <p className="mt-0.5 text-body-secondary">{deepLinkIssue}</p>
            </div>
            <button
              type="button"
              onClick={() => setDeepLinkIssue(null)}
              className="shrink-0 text-caption text-primary hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* `items-start` so the composer keeps its natural height instead
            of stretching to match a taller actions card beside it. */}
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <AskCard onAsk={(q, f) => ask.run(q, f)} busy={running !== null} />
          <ActionsCard
            finding={subject}
            onAsk={(q) => ask.run(q, null)}
            onFindingAction={runFindingAction}
            onPickFinding={() => setPickerOpen(true)}
            onCorrelate={() => correlate.run(selectedFindings)}
            onReport={() => report.run(selectedFindings)}
            selectionCount={selectedFindings.length}
            busy={running !== null}
          />
        </div>

        <section aria-label="Current investigation" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-section-title text-text">Current investigation</h2>
            {results.length > 0 && (
              <span className="rounded-full bg-cyan-soft px-2.5 py-0.5 text-caption font-semibold text-primary">
                {results.length} {results.length === 1 ? "result" : "results"}
              </span>
            )}
            {results.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setResults([]);
                  setSelectedResultId(null);
                }}
                className="ml-auto text-caption text-primary hover:underline"
              >
                Clear session
              </button>
            )}
          </div>

          {unconfigured && (
            <div className="rounded-lg border border-border bg-surface p-6">
              <EmptyState
                icon={<ServerOff className="size-5" aria-hidden="true" />}
                title="AI Service not configured"
                description="No AI Service origin is set for this deployment."
              />
            </div>
          )}

          {running && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2.5 rounded-lg border border-border bg-surface p-4"
            >
              <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
              <span className="text-body-secondary">
                {running.state.status === "running" && running.state.phase === "retrieving"
                  ? "Retrieving compliance sources…"
                  : "Generating analysis…"}
              </span>
            </div>
          )}

          {failed && failed.state.status === "error" && (
            <div className="rounded-lg border border-border bg-surface p-6">
              <ErrorState
                title="Unable to complete the analysis"
                description={failed.state.message}
                action={
                  failed.state.retryable ? (
                    <button
                      type="button"
                      onClick={() => failed.reset()}
                      className="text-label text-primary hover:underline"
                    >
                      Dismiss
                    </button>
                  ) : undefined
                }
              />
            </div>
          )}

          <div className="flex flex-col gap-3">
            {results.length === 0 && !running && !failed && !unconfigured ? (
              <div className="rounded-lg border border-dashed border-border bg-surface p-8">
                <EmptyState
                  icon={<Sparkles className="size-5" aria-hidden="true" />}
                  title="No analysis yet"
                  description="Ask a compliance question, or select a finding to explain, remediate, map across frameworks, or price. Results appear here for this session only — the AI Service stores nothing."
                />
              </div>
            ) : (
              results.map((result) => (
                <ResultBody
                  key={result.id}
                  result={result}
                  selected={result.id === selectedResult?.id}
                  onSelect={() => setSelectedResultId(result.id)}
                  onDismiss={() =>
                    setResults((current) => current.filter((r) => r.id !== result.id))
                  }
                />
              ))
            )}
          </div>
        </section>
      </PageContainer>

      {sourcesOpen && (
        <div
          aria-hidden="true"
          onClick={() => setSourcesOpen(false)}
          className="fixed inset-0 z-40 bg-text/20 xl:hidden"
        />
      )}
      <aside
        aria-label="Sources for the selected analysis"
        className={cn(
          "fixed inset-y-0 right-0 z-50 w-full max-w-md flex-col overflow-y-auto border-l border-border bg-surface p-4 shadow-lg",
          "xl:static xl:z-auto xl:flex xl:w-[360px] xl:shrink-0 xl:shadow-none",
          sourcesOpen ? "flex" : "hidden",
        )}
      >
        <SourcesPanel citations={citations} />
      </aside>

      <Modal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Select findings for AI analysis"
      >
        <FindingPicker
          state={findings.state}
          selectedIds={selectedIds}
          onToggle={toggleFinding}
          onRetry={findings.refetch}
        />
      </Modal>
    </div>
  );
}

function PageHeader() {
  return (
    <div>
      <h1 className="text-page-title text-text">AI Copilot</h1>
      <p className="text-body-secondary mt-1">
        Ask questions, investigate findings, and explore compliance knowledge with grounded AI
        assistance.
      </p>
    </div>
  );
}
