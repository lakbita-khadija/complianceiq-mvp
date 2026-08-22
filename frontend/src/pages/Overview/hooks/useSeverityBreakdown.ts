import { countFindings } from "@/lib/api/findings";
import { useAsyncSection } from "@/hooks/useAsyncSection";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";

export interface SeverityBreakdown {
  critical: number;
  high: number;
  medium: number;
  low: number;
  /** Total findings of ANY status/severity for this tenant — the
   * signal that distinguishes "zero failing findings because nothing
   * has been scanned" (empty) from "zero failing findings because the
   * environment is genuinely clean" (a real, good result). */
  totalFindings: number;
}

/**
 * Five real, individually-exact counts (`GET /findings?...&limit=1`,
 * reading `total`) — never an invented score. Backs both the Security
 * Posture card's severity list and the "Critical Findings" KPI, fetched
 * once here and shared, per §25 ("do not duplicate API calls").
 */
export function useSeverityBreakdown(): AsyncSectionResult<SeverityBreakdown> {
  return useAsyncSection<SeverityBreakdown>(
    async () => {
      const [critical, high, medium, low, totalFindings] = await Promise.all([
        countFindings({ severity: "critical", status: "fail" }),
        countFindings({ severity: "high", status: "fail" }),
        countFindings({ severity: "medium", status: "fail" }),
        countFindings({ severity: "low", status: "fail" }),
        countFindings({}),
      ]);
      return { critical, high, medium, low, totalFindings };
    },
    (data) => data.totalFindings === 0,
    [],
  );
}
