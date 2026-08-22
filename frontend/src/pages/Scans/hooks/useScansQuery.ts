import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, NetworkError, isAbortError } from "@/lib/api/errors";
import { listScans } from "@/lib/api/scans";
import type { ScanPage } from "@/lib/api/scans";

export type ScansQueryState =
  | { status: "loading" }
  | { status: "success"; page: ScanPage }
  | { status: "empty" }
  | { status: "unavailable" }
  | { status: "error"; message: string };

/**
 * The scan table's data source.
 *
 * `unavailable` is a first-class state here rather than an error,
 * because it is the state this endpoint is actually in on every current
 * deployment: `GET /api/v1/scans` is wired to `_UnavailableScanSubmission`
 * in both of Core's composition profiles and answers 503. Retrying that
 * cannot help until an operator configures scanning, so the UI must not
 * offer a retry button that quietly does nothing.
 *
 * There are no filter arguments because the endpoint accepts none — it
 * takes `limit` and `offset` and nothing else.
 */
export function useScansQuery({ limit, offset }: { limit: number; offset: number }) {
  const [state, setState] = useState<ScansQueryState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const refetch = useCallback(() => setAttempt((n) => n + 1), []);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    // The documented exception to this rule: an effect may set state
    // when it synchronises with an external system, and an HTTP request
    // is exactly that. The request starts here, and "loading" is the
    // state that starts with it — there is no render-time value that
    // could be derived instead, because "a fetch is in flight" is not
    // knowable from props.
    // eslint-disable-next-line react/set-state-in-effect
    setState({ status: "loading" });

    listScans({ limit, offset }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        setState(page.items.length === 0 ? { status: "empty" } : { status: "success", page });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        if (error instanceof ApiError && error.status === 503) {
          setState({ status: "unavailable" });
        } else if (error instanceof NetworkError) {
          setState({ status: "error", message: "Unable to connect to ComplianceIQ." });
        } else if (error instanceof ApiError) {
          setState({ status: "error", message: error.message });
        } else {
          setState({ status: "error", message: "Something went wrong." });
        }
      });

    return () => controller.abort();
  }, [limit, offset, attempt]);

  return { state, refetch };
}
