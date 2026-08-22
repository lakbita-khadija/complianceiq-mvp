import { listScores } from "@/lib/api/scores";
import type { ComplianceScoreResource } from "@/lib/api/scores";
import { useAsyncSection } from "@/hooks/useAsyncSection";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";

/**
 * `GET /api/v1/scores?scope=framework` — whatever frameworks Core has
 * actually scored, and nothing assumed. The set is not fixed (Rules'
 * `framework` field is a free string, per the Core repo's domain model)
 * — this renders however many rows come back, including zero.
 */
export function useFrameworkScores(): AsyncSectionResult<ComplianceScoreResource[]> {
  return useAsyncSection<ComplianceScoreResource[]>(
    async () => (await listScores("framework", 50)).items,
    (items) => items.length === 0,
    [],
  );
}
