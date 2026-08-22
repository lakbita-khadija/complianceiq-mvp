import { getScan } from "@/lib/api/scans";
import type { ScanResource } from "@/lib/api/scans";
import { useAsyncSection } from "@/hooks/useAsyncSection";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";

/**
 * `GET /api/v1/scans/{scan_key}` for the drawer.
 *
 * The detail response carries the same `ScanResource` shape as a list
 * row — unlike findings, where the detail endpoint alone returns
 * `graph_context`. It is fetched anyway so an open drawer reflects a
 * running scan's latest counts on refresh rather than the values
 * captured when the row was first listed.
 */
export function useScanDetail(scanKey: string | null): AsyncSectionResult<ScanResource | null> {
  return useAsyncSection<ScanResource | null>(
    () => (scanKey ? getScan(scanKey) : Promise.resolve(null)),
    () => false,
    [scanKey],
  );
}
