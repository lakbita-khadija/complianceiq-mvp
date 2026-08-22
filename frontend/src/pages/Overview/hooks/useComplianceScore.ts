import { getCurrentScore } from "@/lib/api/scores";
import type { ComplianceScoreResource } from "@/lib/api/scores";
import { useAsyncSection } from "@/hooks/useAsyncSection";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";

/**
 * `GET /api/v1/scores/current?scope=tenant` — "the dashboard's headline
 * number" per that endpoint's own description. Treated as empty when
 * Core has computed nothing yet (404 → `null`) OR when it has a row but
 * `score` itself is `null` (nothing determinate evaluated) — the
 * backend's own contract for that field: never coerce it to 0 or 100.
 * `data` stays nullable in the success type rather than cast away, so
 * a consumer can't forget the check.
 */
export function useComplianceScore(): AsyncSectionResult<ComplianceScoreResource | null> {
  return useAsyncSection<ComplianceScoreResource | null>(
    () => getCurrentScore("tenant"),
    (data) => data === null || data.score === null,
    [],
  );
}
