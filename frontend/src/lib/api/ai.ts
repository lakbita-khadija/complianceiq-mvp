import { AI_BASE_URL, apiClient } from "./client";
import type { RequestOptions } from "./client";

/**
 * The ComplianceIQ AI Service contract.
 *
 * A SEPARATE backend from Core, at its own origin, sharing Core's bearer
 * token (identical `sub` / `tenant_id` / `roles` / `iss` / `aud` claims)
 * and Core's `{error: {code, message, ...}}` envelope. Every type here
 * was read from the service's Pydantic models and then confirmed against
 * the shapes a running instance actually returned.
 *
 * What the service does NOT have, and therefore is not modelled here:
 *   - streaming (no SSE, no chunked endpoint)
 *   - conversations, sessions or message history (every call is stateless)
 *   - a suggested-questions endpoint
 *   - any confidence score
 *   - any endpoint accepting a scan, resource, attack path, or posture
 */

/** The retrieval corpus's closed framework vocabulary. Not a free string:
 * a value outside this set is a 422 from the service. */
export const AI_FRAMEWORKS = ["iso_27001", "loi_05_20", "dnssi", "nist_csf", "soc_2"] as const;
export type AiFramework = (typeof AI_FRAMEWORKS)[number];

export const AI_FRAMEWORK_LABELS: Record<AiFramework, string> = {
  iso_27001: "ISO/IEC 27001",
  loi_05_20: "Loi 05-20",
  dnssi: "DNSSI",
  nist_csf: "NIST CSF",
  soc_2: "SOC 2",
};

/**
 * A reference to one control in one framework, produced by retrieval.
 *
 * `reference` is the human locator the corpus itself carries (source
 * document + control title). There is no relevance score, page number or
 * URL on the wire — so none is rendered.
 */
export interface Citation {
  framework: AiFramework;
  control_id: string;
  reference: string;
}

/**
 * The 11-field finding shape the AI Service accepts. Deliberately NOT
 * `FindingResource`: this contract's status is two-valued, and its
 * framework/domain are closed vocabularies. Core publishes exactly this
 * projection at `/findings/ai-contract`, which is where every value here
 * comes from — the frontend never builds one itself.
 */
export interface AiFindingContract {
  id: string;
  tenant_id: string;
  resource_id: string;
  rule_id: string;
  framework: string;
  control_id: string;
  domain: string;
  status: "pass" | "fail";
  severity: "critical" | "high" | "medium" | "low";
  evidence: Record<string, unknown>;
  detected_at: string;
}

/** `POST /ai/ask`. */
export interface CopilotAnswer {
  question: string;
  answer: string;
  citations: Citation[];
  /**
   * The service's grounding flag. Read its meaning precisely: it is set
   * when an answer was produced with retrieved sources attached — the
   * graph verifies the retrieved citations against themselves, and the
   * retrieval score threshold defaults to 0, so this is true for almost
   * every question. It is NOT a confidence score and must never be
   * rendered as one.
   */
  citation_verified: boolean;
  /** True when retrieval returned nothing and the service declined. */
  abstained: boolean;
}

/** `POST /ai/enrich` — a finding plus its grounded explanation. */
export interface EnrichedFinding extends AiFindingContract {
  explanation: string;
  citations: Citation[];
  citation_verified: boolean;
}

/** `POST /ai/remediate`. */
export interface RemediationProposal {
  finding_id: string;
  terraform: string;
  justification: string;
  citations: Citation[];
  /** Structurally forced to `false` by the service — a caller-supplied
   * `true` is discarded. Nothing in this frontend may treat a proposal
   * as applied, and the UI states that permanently. */
  approved: boolean;
}

export interface MappedControl {
  framework: AiFramework;
  control_id: string;
  reference: string;
}

/** `POST /ai/map`. */
export interface ControlMapping {
  finding_id: string;
  source_framework: string;
  source_control_id: string;
  summary: string;
  mappings: MappedControl[];
  citations: Citation[];
  citation_verified: boolean;
}

/**
 * `POST /ai/financial`.
 *
 * `min_mad` / `max_mad` are DECIMAL STRINGS on the wire, and they are
 * computed deterministically (a severity band times a domain multiplier)
 * — not generated. Only `rationale` comes from the model. `assumptions`
 * states the inputs verbatim, and the UI shows them, because a range
 * without its assumptions is a number nobody can challenge.
 */
export interface FinancialRiskAssessment {
  finding_id: string | null;
  risk_id: string | null;
  min_mad: string;
  max_mad: string;
  rationale: string;
  assumptions: string[];
}

/** `POST /ai/correlate`. One narrative over several findings. */
export interface CorrelateResponse {
  narrative: string;
}

/** `POST /ai/report`. */
export interface ReportDraft {
  tenant_id: string;
  executive_summary: string;
  finding_count: number;
  severity_breakdown: Record<string, number>;
  generated_at: string;
}

/** Raised when no AI origin is configured. Not an error condition — an
 * AI Service is optional, and the page renders a distinct state. */
export class AiNotConfiguredError extends Error {
  constructor() {
    super("No AI Service is configured for this deployment.");
    this.name = "AiNotConfiguredError";
  }
}

export function isAiConfigured(): boolean {
  return AI_BASE_URL !== null;
}

/**
 * Every AI call goes through here.
 *
 * `suppressUnauthorizedHandler` is deliberate: a 401 from the AI Service
 * means *that* service rejected the token — most often because its
 * issuer/audience/public key are misconfigured — which says nothing
 * about the Core session. Letting it reach the global handler would log
 * a working session out because a second, optional service is
 * misconfigured. It surfaces in the AI panel instead.
 */
function aiPost<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  if (AI_BASE_URL === null) return Promise.reject(new AiNotConfiguredError());
  const options: RequestOptions = {
    baseUrl: AI_BASE_URL,
    signal,
    suppressUnauthorizedHandler: true,
  };
  return apiClient.post<T>(path, body, options);
}

const AI = "/api/v1/ai";

export function askCopilot(
  question: string,
  framework: AiFramework | null,
  signal?: AbortSignal,
): Promise<CopilotAnswer> {
  // `framework` is omitted rather than sent as null: the request model
  // forbids extra fields and treats an absent key as "no scope".
  return aiPost<CopilotAnswer>(
    `${AI}/ask`,
    framework ? { question, framework } : { question },
    signal,
  );
}

export function enrichFindings(
  findings: AiFindingContract[],
  signal?: AbortSignal,
): Promise<EnrichedFinding[]> {
  return aiPost<EnrichedFinding[]>(`${AI}/enrich`, { findings }, signal);
}

export function remediateFinding(
  finding: AiFindingContract,
  signal?: AbortSignal,
): Promise<RemediationProposal> {
  return aiPost<RemediationProposal>(`${AI}/remediate`, { finding }, signal);
}

export function mapControl(
  finding: AiFindingContract,
  signal?: AbortSignal,
): Promise<ControlMapping> {
  return aiPost<ControlMapping>(`${AI}/map`, { finding }, signal);
}

export function assessFinancialRisk(
  finding: AiFindingContract,
  signal?: AbortSignal,
): Promise<FinancialRiskAssessment> {
  return aiPost<FinancialRiskAssessment>(`${AI}/financial`, { finding }, signal);
}

export function correlateFindings(
  findings: AiFindingContract[],
  signal?: AbortSignal,
): Promise<CorrelateResponse> {
  return aiPost<CorrelateResponse>(`${AI}/correlate`, { findings }, signal);
}

export function draftReport(
  findings: EnrichedFinding[],
  signal?: AbortSignal,
): Promise<ReportDraft> {
  return aiPost<ReportDraft>(`${AI}/report`, { findings }, signal);
}
