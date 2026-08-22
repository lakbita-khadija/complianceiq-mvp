import type { AiFindingContract } from "./ai";
import { apiClient } from "./client";
import { ApiError } from "./errors";
import type { PageResponse } from "./pagination";

/**
 * Field-for-field against `presentation/schemas.py::FindingResource` in
 * the Core repository. Notably absent, because the backend doesn't
 * return them: a human-readable `title`, a `cloud_provider` field, and
 * any lifecycle/ticket status (`open`/`resolved`/...) — `status` here is
 * the rule engine's four-valued evaluation outcome, a different concept.
 * Overview's components work around these gaps explicitly rather than
 * inventing the missing fields — see the Phase 2 report.
 */
export type FindingSeverity = "critical" | "high" | "medium" | "low";
export type FindingStatus = "fail" | "pass" | "unknown" | "indeterminate";

export interface FindingResource {
  id: string;
  tenant_id: string;
  resource_id: string;
  rule_id: string;
  framework: string;
  control_id: string;
  domain: string;
  status: FindingStatus;
  severity: FindingSeverity;
  evidence: Record<string, unknown>;
  detected_at: string;
  region: string | null;
  account_id: string | null;
  scan_key: string | null;
  logical_finding_id: string | null;
  risk: number | null;
  confidence: number | null;
  related_attack_path_ids: string[];
  related_resources: string[];
  indeterminate_resources: string[];
  graph_context: Record<string, unknown> | null;
}

/**
 * The lifecycle state of the *logical* finding behind this one
 * (`domain/scans/lifecycle.py::LifecycleState`) — a real, persisted
 * state machine on the backend, accepted here as a query filter.
 *
 * It is deliberately NOT part of `FindingResource`: the API can filter
 * by it but never returns it per row, so the UI can offer this as a
 * filter and must not render it as a per-finding badge. See the Phase 3
 * report.
 */
export type FindingLifecycleState = "open" | "resolved" | "reopened" | "suppressed";

export type FindingSort = "detected_at_desc" | "detected_at_asc" | "severity_desc";

export interface FindingFilters {
  severity?: FindingSeverity;
  status?: FindingStatus;
  lifecycleState?: FindingLifecycleState;
  framework?: string;
  domain?: string;
  provider?: "aws" | "azure";
  resourceId?: string;
  ruleId?: string;
  scanKey?: string;
  accountId?: string;
  /** ISO 8601. Maps to the API's `detected_after` / `detected_before`. */
  detectedAfter?: string;
  detectedBefore?: string;
}

export interface ListFindingsOptions extends FindingFilters {
  limit?: number;
  offset?: number;
  sort?: FindingSort;
}

const FINDINGS_PATH = "/api/v1/findings";

/**
 * `GET /api/v1/findings`. Tenant scoping is implicit (from the JWT) —
 * there is no `tenant_id` query parameter to pass, and none is exposed
 * here to accidentally introduce one (§23).
 */
export function listFindings(
  options: ListFindingsOptions = {},
  signal?: AbortSignal,
): Promise<PageResponse<FindingResource>> {
  const {
    limit,
    offset,
    sort,
    severity,
    status,
    lifecycleState,
    framework,
    domain,
    provider,
    resourceId,
    ruleId,
    scanKey,
    accountId,
    detectedAfter,
    detectedBefore,
  } = options;
  return apiClient.get<PageResponse<FindingResource>>(FINDINGS_PATH, {
    signal,
    query: {
      limit,
      offset,
      sort,
      severity,
      status,
      lifecycle_state: lifecycleState,
      framework,
      domain,
      provider,
      resource_id: resourceId,
      rule_id: ruleId,
      scan_key: scanKey,
      account_id: accountId,
      detected_after: detectedAfter,
      detected_before: detectedBefore,
    },
  });
}

/**
 * `GET /api/v1/findings/{id}` — the ONLY endpoint that returns
 * `graph_context` (the list endpoint always sends `null` for it, since
 * a resource's edge count is unbounded). Returns `null` for a finding
 * that doesn't exist *in this tenant* — the API answers 404 identically
 * whether it is absent or belongs to someone else, by design.
 */
export async function getFinding(id: string, signal?: AbortSignal): Promise<FindingResource | null> {
  try {
    return await apiClient.get<FindingResource>(`${FINDINGS_PATH}/${encodeURIComponent(id)}`, { signal });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "status" in error &&
      (error as { status: unknown }).status === 404
    ) {
      return null;
    }
    throw error;
  }
}

/**
 * The exact `total` for one filter combination, at minimal transfer
 * cost (`limit: 1` — only the count is needed, not the rows). Used to
 * build severity-breakdown counts from real, individually-accurate
 * queries rather than paginating through everything client-side.
 */
export async function countFindings(filters: FindingFilters): Promise<number> {
  const page = await listFindings({ ...filters, limit: 1, offset: 0 });
  return page.total;
}

/**
 * The AI-contract projection of a finding: `GET /findings/{id}/ai-contract`.
 *
 * This is the bridge between Core and the AI Service. The AI Service's
 * `Finding` model is a strict 11-field shape whose `status` is only
 * `pass`/`fail` and whose framework/domain are closed vocabularies —
 * `FindingResource` satisfies none of that. Core publishes this exact
 * projection for the purpose, so the frontend fetches it rather than
 * attempting a translation it has no authority to make.
 *
 * Returns:
 *  - the contract, when the finding can be represented;
 *  - `"not_found"` when there is no such finding in this tenant;
 *  - `"untranslatable"` on the API's 409, which it returns for a finding
 *    that is inconclusive (`unknown`/`indeterminate` — the scanner
 *    reached no verdict, and the boundary refuses to invent one) or
 *    whose framework/domain is outside the contract's vocabulary.
 *
 * The third case is a real, reachable outcome for real findings, not an
 * error to swallow: callers surface it as "this finding cannot be sent
 * to the AI Service", with the reason.
 */
export type AiContractResult =
  | { kind: "ok"; finding: AiFindingContract }
  | { kind: "not_found" }
  | { kind: "untranslatable"; message: string };

export async function getFindingAiContract(
  id: string,
  signal?: AbortSignal,
): Promise<AiContractResult> {
  try {
    const finding = await apiClient.get<AiFindingContract>(
      `${FINDINGS_PATH}/${encodeURIComponent(id)}/ai-contract`,
      { signal },
    );
    return { kind: "ok", finding };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { kind: "not_found" };
    if (error instanceof ApiError && error.status === 409) {
      return { kind: "untranslatable", message: error.message };
    }
    throw error;
  }
}

/**
 * `GET /findings/ai-contract` — the same list, projected.
 *
 * Inconclusive findings are OMITTED by the API rather than coerced, so
 * `items.length` can be smaller than the page size while `total` still
 * counts every match. Callers that show a count must use `items.length`,
 * not `total`, or they will claim rows the AI Service never received.
 */
export function listFindingsAiContract(
  options: ListFindingsOptions = {},
  signal?: AbortSignal,
): Promise<PageResponse<AiFindingContract>> {
  const { limit, offset, sort, severity, status, framework, domain, provider, scanKey } = options;
  return apiClient.get<PageResponse<AiFindingContract>>(`${FINDINGS_PATH}/ai-contract`, {
    signal,
    query: {
      limit,
      offset,
      sort,
      severity,
      status,
      framework,
      domain,
      provider,
      scan_key: scanKey,
    },
  });
}
