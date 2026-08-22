import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { listFindings } from "@/lib/api/findings";
import type { FindingFilters, FindingResource, FindingSort } from "@/lib/api/findings";
import { ApiError, NetworkError, isAbortError } from "@/lib/api/errors";
import type { PageResponse } from "@/lib/api/pagination";

export type FindingsQueryState =
  | { status: "loading" }
  | { status: "success"; page: PageResponse<FindingResource> }
  | { status: "empty"; filtered: boolean }
  | { status: "error"; message: string };

export interface UseFindingsQueryArgs {
  filters: FindingFilters;
  sort: FindingSort;
  limit: number;
  offset: number;
}

/**
 * The table's single data source. Distinct from `useAsyncSection`
 * (which models one independent dashboard card) because this one is a
 * *paginated, re-queried* list: it re-runs on every filter/sort/page
 * change, and each in-flight request must be cancellable so a fast
 * typist's earlier query can't land after a later one and overwrite it.
 *
 * `empty` carries `filtered` so the UI can tell the two genuinely
 * different empty states apart: "this tenant has no findings at all"
 * versus "your filters matched nothing" — which need different copy and
 * different actions.
 */
export function useFindingsQuery({ filters, sort, limit, offset }: UseFindingsQueryArgs) {
  const [state, setState] = useState<FindingsQueryState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const refetch = useCallback(() => setAttempt((n) => n + 1), []);

  // Serialized so the effect re-runs on VALUE changes, not on the new
  // object identity a parent creates every render.
  const filterKey = JSON.stringify(filters);
  const hasFilters = useMemo(
    () => Object.values(filters).some((value) => value !== undefined && value !== ""),
    [filterKey], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    setState({ status: "loading" });

    listFindings({ ...filters, sort, limit, offset }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        setState(
          page.items.length === 0
            ? { status: "empty", filtered: hasFilters }
            : { status: "success", page },
        );
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        if (error instanceof NetworkError) {
          setState({ status: "error", message: "Unable to connect to ComplianceIQ." });
        } else if (error instanceof ApiError) {
          setState({ status: "error", message: error.message });
        } else {
          setState({ status: "error", message: "Something went wrong." });
        }
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, sort, limit, offset, attempt]);

  return { state, refetch };
}
