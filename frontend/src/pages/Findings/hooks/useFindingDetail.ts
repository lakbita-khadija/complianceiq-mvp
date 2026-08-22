import { getFinding } from "@/lib/api/findings";
import type { FindingResource } from "@/lib/api/findings";
import { useAsyncSection } from "@/hooks/useAsyncSection";
import type { AsyncSectionResult } from "@/hooks/useAsyncSection";

/**
 * `GET /api/v1/findings/{id}` for the investigation drawer.
 *
 * Refetched rather than reusing the row already in hand, because the
 * detail endpoint is the only one that populates `graph_context` — the
 * list endpoint always returns `null` there regardless of whether
 * context exists.
 *
 * `null` (a 404) surfaces as `empty`, not `error`: within this tenant it
 * simply isn't there, which is a legitimate answer rather than a failure.
 */
export function useFindingDetail(id: string | null): AsyncSectionResult<FindingResource | null> {
  return useAsyncSection<FindingResource | null>(
    async () => (id === null ? null : getFinding(id)),
    (data) => data === null,
    [id],
  );
}
