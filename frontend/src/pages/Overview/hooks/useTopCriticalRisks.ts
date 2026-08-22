import { listFindings } from "@/lib/api/findings";
import type { FindingResource } from "@/lib/api/findings";
import { useAsyncSection } from "@/hooks/useAsyncSection";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";

/**
 * The highest-severity open findings, real severity-priority order:
 * critical first, filled with high only if there aren't `limit` of
 * those. Two calls at most — never a client-side scan of every finding
 * to rank them, which the API's own filters already do server-side.
 */
export function useTopCriticalRisks(limit = 4): AsyncSectionResult<FindingResource[]> {
  return useAsyncSection<FindingResource[]>(
    async () => {
      const critical = await listFindings({
        severity: "critical",
        status: "fail",
        limit,
        sort: "detected_at_desc",
      });
      if (critical.items.length >= limit) return critical.items;

      const high = await listFindings({
        severity: "high",
        status: "fail",
        limit: limit - critical.items.length,
        sort: "detected_at_desc",
      });
      return [...critical.items, ...high.items];
    },
    (items) => items.length === 0,
    [limit],
  );
}
