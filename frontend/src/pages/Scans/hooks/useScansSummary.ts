import { listScans, MAX_SCAN_LIMIT } from "@/lib/api/scans";
import type { ScanResource, ScanStatus } from "@/lib/api/scans";
import { useAsyncSection } from "@/hooks/useAsyncSection";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";

export interface ScansSummary {
  total: number;
  running: number;
  completed: number;
  failed: number;
  /** How many scans the counts were computed over. */
  windowSize: number;
  /** True when more scans exist beyond the counted window, so every
   * count is a floor rather than an exact total. The UI must say so. */
  truncated: boolean;
  /** Newest scan, for the "Last scan" strip. The endpoint documents its
   * ordering as newest-first, so this is `items[0]`, not a client sort
   * over an unordered set. */
  lastScan: ScanResource | null;
  /** The first non-terminal scan, if any. */
  activeScan: ScanResource | null;
}

const ACTIVE: ScanStatus[] = ["running", "queued"];

/**
 * Summary counts, derived — and the derivation's limits are part of the
 * contract, not a detail to gloss over.
 *
 * Core exposes **no aggregate scan endpoint and no `total`**: the list
 * route returns a bare array. So the only mathematically valid way to
 * produce a count is to count real rows, over a bounded window. This
 * reads the largest window the API permits (100) and reports both the
 * counts and the fact that they may be a floor, so the UI can label
 * them honestly instead of presenting a window count as a grand total.
 */
export function useScansSummary(): AsyncSectionResult<ScansSummary> {
  return useAsyncSection<ScansSummary>(
    async () => {
      const page = await listScans({ limit: MAX_SCAN_LIMIT - 1, offset: 0 });
      const items = page.items;
      return {
        total: items.length,
        running: items.filter((s) => ACTIVE.includes(s.status)).length,
        completed: items.filter((s) => s.status === "completed").length,
        failed: items.filter((s) => s.status === "failed").length,
        windowSize: items.length,
        truncated: page.hasMore,
        lastScan: items[0] ?? null,
        activeScan: items.find((s) => ACTIVE.includes(s.status)) ?? null,
      };
    },
    (data) => data.windowSize === 0,
    [],
  );
}
