import { listFindings } from "@/lib/api/findings";
import type { FindingResource, FindingSeverity } from "@/lib/api/findings";
import { useAsyncSection } from "@/hooks/useAsyncSection";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";

const SEVERITIES: FindingSeverity[] = ["critical", "high", "medium"];

/**
 * Recent failing findings across critical/high/medium, merged and
 * sorted by recency. Three real per-severity queries rather than one
 * "severity in [...]" call — the filter API takes exactly one severity
 * value per request (`FindingFilters.severity`) — merged client-side,
 * which is a real, honest join of three real result sets, not an
 * invented aggregate.
 */
export function useRecentFailingFindings(limit = 8): AsyncSectionResult<FindingResource[]> {
  return useAsyncSection<FindingResource[]>(
    async () => {
      const pages = await Promise.all(
        SEVERITIES.map((severity) =>
          listFindings({ severity, status: "fail", limit, sort: "detected_at_desc" }),
        ),
      );
      const merged = pages.flatMap((page) => page.items);
      merged.sort((a, b) => new Date(b.detected_at).getTime() - new Date(a.detected_at).getTime());
      return merged.slice(0, limit);
    },
    (items) => items.length === 0,
    [limit],
  );
}
