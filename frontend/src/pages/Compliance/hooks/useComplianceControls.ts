import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ApiError, NetworkError, isAbortError } from "@/lib/api/errors";
import { listFindings } from "@/lib/api/findings";
import type { FindingFilters } from "@/lib/api/findings";
import { aggregateControls, sortControls } from "@/lib/compliance/controls";
import type { AggregatedControl } from "@/lib/compliance/controls";

/** The API caps `limit` at 100 and rejects more with a 422. Controls are
 * aggregated from findings, so this is the widest single window the
 * aggregate can be built from. */
const WINDOW = 100;

export interface ControlsResult {
  controls: AggregatedControl[];
  /** Findings actually aggregated. */
  windowSize: number;
  /** True when more findings matched than the window could hold, so the
   * control set is a subset. The UI must say so rather than implying a
   * complete framework view. */
  truncated: boolean;
  total: number;
}

export type ControlsState =
  | { status: "loading" }
  | { status: "success"; data: ControlsResult }
  | { status: "empty"; filtered: boolean }
  | { status: "error"; message: string };

/**
 * The controls workspace's data source.
 *
 * There is no controls endpoint, so this queries the real
 * `GET /api/v1/findings` with real server-side filters and aggregates
 * the result by `control_id`. Every filter passed here is one the API
 * genuinely accepts; nothing is filtered client-side except free text,
 * which the API has no parameter for at all.
 */
export function useComplianceControls(filters: FindingFilters) {
  const [state, setState] = useState<ControlsState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const refetch = useCallback(() => setAttempt((n) => n + 1), []);
  const controllerRef = useRef<AbortController | null>(null);

  const filterKey = JSON.stringify(filters);
  const hasFilters = useMemo(
    () => Object.values(filters).some((v) => v !== undefined && v !== ""),
    [filterKey], // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    // Synchronising with an external system (an HTTP request): the
    // request begins here and "loading" is the state that begins with
    // it. There is no render-time value to derive it from.
    // eslint-disable-next-line react/set-state-in-effect
    setState({ status: "loading" });

    listFindings({ ...filters, limit: WINDOW, offset: 0, sort: "detected_at_desc" }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        if (page.items.length === 0) {
          setState({ status: "empty", filtered: hasFilters });
          return;
        }
        setState({
          status: "success",
          data: {
            controls: sortControls(aggregateControls(page.items)),
            windowSize: page.items.length,
            truncated: page.total > page.items.length,
            total: page.total,
          },
        });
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
  }, [filterKey, attempt]);

  return { state, refetch };
}
