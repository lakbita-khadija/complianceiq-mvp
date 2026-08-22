import { apiClient } from "./client";
import type { PageResponse } from "./pagination";

/** Field-for-field against `ComplianceScoreResource` / `ScoreCountsResource`. */
export type ScoreScope = "tenant" | "framework" | "domain" | "scan";

export interface ScoreCountsResource {
  passed: number;
  failed: number;
  indeterminate: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
}

export interface ComplianceScoreResource {
  tenant_id: string;
  scope: ScoreScope;
  scope_value: string | null;
  /** Percent of DETERMINATE checks passed. `null` means nothing
   * determinate was evaluated — render as "no data", never as 0. */
  score: number | null;
  /** Percent of checks that could be determined — the honesty
   * companion to `score` (a 100% score over 1% coverage is not a
   * posture). */
  coverage: number | null;
  counts: ScoreCountsResource;
  computed_at: string;
  scan_key: string | null;
}

const SCORES_PATH = "/api/v1/scores";

/**
 * `GET /api/v1/scores/current` — "the dashboard's headline number"
 * per the endpoint's own description. `null` when no score has been
 * computed for this scope yet (Core returns 404 for that case).
 */
export async function getCurrentScore(
  scope: ScoreScope = "tenant",
  scopeValue?: string,
): Promise<ComplianceScoreResource | null> {
  try {
    return await apiClient.get<ComplianceScoreResource>(`${SCORES_PATH}/current`, {
      query: { scope, scope_value: scopeValue },
    });
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

/** `GET /api/v1/scores?scope=framework` — one row per framework the
 * backend has actually scored. Never assume which frameworks exist. */
export function listScores(scope: ScoreScope, limit = 50): Promise<PageResponse<ComplianceScoreResource>> {
  return apiClient.get<PageResponse<ComplianceScoreResource>>(SCORES_PATH, {
    query: { scope, limit },
  });
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error as { status: unknown }).status === 404
  );
}
