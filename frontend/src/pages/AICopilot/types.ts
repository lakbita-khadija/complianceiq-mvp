import type {
  Citation,
  ControlMapping,
  CopilotAnswer,
  CorrelateResponse,
  EnrichedFinding,
  FinancialRiskAssessment,
  RemediationProposal,
  ReportDraft,
} from "@/lib/api/ai";

/**
 * One completed analysis in the current session.
 *
 * The AI Service is stateless — no conversation id, no history endpoint,
 * nothing persisted server-side. So this is React state for the current
 * session only, and the UI calls it "Current investigation" rather than
 * dressing it up as a saved conversation. Reloading the page clears it,
 * which is the truth about what the backend stores.
 *
 * `at` is when THIS CLIENT received the result. It is a local timestamp,
 * not a backend field, and is only ever rendered as a relative time on
 * the card — never presented as a server-recorded event time.
 */
export type SessionResultPayload =
  | { kind: "answer"; data: CopilotAnswer }
  | { kind: "explanation"; data: EnrichedFinding }
  | { kind: "remediation"; data: RemediationProposal }
  | { kind: "mapping"; data: ControlMapping }
  | { kind: "financial"; data: FinancialRiskAssessment }
  | { kind: "correlation"; data: CorrelateResponse; findingCount: number }
  | { kind: "report"; data: ReportDraft };

/** `Omit` over a union distributes and loses the per-variant fields, so
 * the payload union is named separately and intersected here. */
export type SessionResult = SessionResultPayload & { id: string; at: string };

/** The citations a result carries, or none. Correlation and report
 * responses genuinely have no citations field — the service returns a
 * bare narrative and a bare summary — so they contribute no sources and
 * the panel says so rather than showing a stale set. */
export function citationsOf(result: SessionResult): Citation[] {
  switch (result.kind) {
    case "answer":
    case "explanation":
    case "remediation":
    case "mapping":
      return result.data.citations;
    default:
      return [];
  }
}

export function makeResultId(): string {
  return `r-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
