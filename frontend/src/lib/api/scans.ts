import { apiClient } from "./client";

/**
 * Field-for-field against `presentation/schemas.py::ScanResource`.
 *
 * Note what is NOT here, because the reference design implies it and
 * the backend does not return it: no progress percentage, no current
 * execution stage, no per-stage event timeline, no "controls evaluated"
 * count, and no denominator for `resource_count` (there is no
 * "142 of 248"). See the Phase 4 report.
 */
export type ScanStatus = "queued" | "running" | "completed" | "partial" | "failed" | "cancelled";

/** One service-level failure inside a scan. Populated when a scan is
 * `partial` or `failed`; this is the real evidence behind those states. */
export interface ScanErrorResource {
  provider: string;
  service: string;
  operation: string;
  error_code: string;
  message: string;
  retryable: boolean;
  occurred_at: string;
}

export interface ScanResource {
  scan_key: string;
  tenant_id: string;
  provider: string;
  account_id: string | null;
  directory_id: string | null;
  regions: string[];
  status: ScanStatus;
  started_at: string;
  completed_at: string | null;
  duration_seconds: number | null;
  resource_count: number;
  finding_count: number;
  pass_count: number;
  fail_count: number;
  indeterminate_count: number;
  critical_count: number;
  high_count: number;
  medium_count: number;
  low_count: number;
  error_count: number;
  errors: ScanErrorResource[];
}

const SCANS_PATH = "/api/v1/scans";

/** The API's hard cap (`Query(ge=1, le=100)`) — exceeding it is a 422,
 * not a silent clamp. */
export const MAX_SCAN_LIMIT = 100;

/**
 * `GET /api/v1/scans` returns a **bare array**, not the
 * `items/total/limit/offset/has_more` envelope `/findings` and
 * `/scores` use. There is no `total` and no `has_more` anywhere in the
 * contract, so a page count cannot be computed and must not be shown.
 *
 * `hasMore` below is honestly derived rather than reported by the
 * server: we request one row more than we intend to display, and the
 * presence of that extra row proves another page exists. The extra row
 * is dropped before returning. `limit` is therefore capped one below
 * the API maximum so the probe itself can never trip the 422.
 */
export interface ScanPage {
  items: ScanResource[];
  limit: number;
  offset: number;
  hasMore: boolean;
}

export async function listScans(
  { limit, offset }: { limit: number; offset: number },
  signal?: AbortSignal,
): Promise<ScanPage> {
  const probe = Math.min(limit + 1, MAX_SCAN_LIMIT);
  const rows = await apiClient.get<ScanResource[]>(SCANS_PATH, {
    signal,
    query: { limit: probe, offset },
  });
  const hasMore = rows.length > limit;
  return { items: hasMore ? rows.slice(0, limit) : rows, limit, offset, hasMore };
}

/**
 * `GET /api/v1/scans/{scan_key}`. Returns `null` for a scan that does
 * not exist *in this tenant* — the API answers 404 identically whether
 * it is absent or belongs to someone else, by design.
 */
export async function getScan(scanKey: string, signal?: AbortSignal): Promise<ScanResource | null> {
  try {
    return await apiClient.get<ScanResource>(`${SCANS_PATH}/${encodeURIComponent(scanKey)}`, { signal });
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
 * The real `POST /api/v1/scans` body (`ScanRequest`), typed for
 * completeness of the contract — deliberately NOT called anywhere.
 *
 * Submission requires the `scanner` role AND is wired to
 * `_UnavailableScanSubmission` in every current composition profile, so
 * it answers 503 on any deployment this frontend can reach today.
 * Shipping a working-looking "New Scan" flow against it would be a
 * button that always fails. See the Phase 4 report.
 */
export interface ScanRequestBody {
  provider: "aws" | "azure";
  account_id?: string | null;
  directory_id?: string | null;
  regions?: string[];
}
