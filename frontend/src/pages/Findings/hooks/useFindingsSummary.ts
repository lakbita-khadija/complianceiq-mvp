import { countFindings } from "@/lib/api/findings";
import type { FindingFilters } from "@/lib/api/findings";
import { useAsyncSection } from "@/hooks/useAsyncSection";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";

export interface FindingsSummary {
  critical: number;
  high: number;
  medium: number;
  low: number;
  /** Every finding matching the current filters, any severity/status. */
  total: number;
  /** The four-valued evaluation-outcome split — the honest replacement
   * for the reference image's "Open / In Progress / Resolved / Accepted
   * Risk" donut, which describes a lifecycle the API never returns. */
  failing: number;
  passing: number;
  inconclusive: number;
}

/**
 * Eight exact counts, each from a real `total` on its own filtered
 * query (`limit: 1` — only the count is transferred). Never derived by
 * paginating the whole set client-side, and never estimated.
 *
 * The severity counts are scoped to `status=fail`: an unfixed *passing*
 * control is not a "critical finding" in any useful sense, and counting
 * it as one would inflate the number an operator triages against.
 */
export function useFindingsSummary(filters: FindingFilters): AsyncSectionResult<FindingsSummary> {
  // The strip is a severity/status OVERVIEW and doubles as a filter
  // control, so it must not be scoped by the severity/status the user
  // has already picked — otherwise selecting "critical" would zero out
  // every other card and the strip could never be used to switch back.
  // Every other active filter (framework, provider, account, …) still
  // applies, so the numbers stay consistent with the table beneath.
  const { severity: _severity, status: _status, ...scope } = filters;
  const scopeKey = JSON.stringify(scope);

  return useAsyncSection<FindingsSummary>(
    async () => {
      const [critical, high, medium, low, total, failing, passing, unknown, indeterminate] =
        await Promise.all([
          countFindings({ ...scope, severity: "critical", status: "fail" }),
          countFindings({ ...scope, severity: "high", status: "fail" }),
          countFindings({ ...scope, severity: "medium", status: "fail" }),
          countFindings({ ...scope, severity: "low", status: "fail" }),
          countFindings(scope),
          countFindings({ ...scope, status: "fail" }),
          countFindings({ ...scope, status: "pass" }),
          countFindings({ ...scope, status: "unknown" }),
          countFindings({ ...scope, status: "indeterminate" }),
        ]);
      return {
        critical,
        high,
        medium,
        low,
        total,
        failing,
        passing,
        inconclusive: unknown + indeterminate,
      };
    },
    (data) => data.total === 0,
    [scopeKey],
  );
}
