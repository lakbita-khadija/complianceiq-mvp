import { useCallback, useEffect, useState } from "react";

import { ApiError, NetworkError } from "@/lib/api/errors";

/**
 * The state every Overview section is allowed to be in. Deliberately
 * four terminal states, not two — §18/§19/§20 draw a real distinction
 * this type enforces:
 *
 * - `empty` — the backend answered; there is genuinely nothing there
 *   yet (a fresh tenant, no findings). Not an error.
 * - `unavailable` — the backend answered with `503 service_unavailable`
 *   — a capability this deployment hasn't wired (e.g. scan listing;
 *   see `_UnavailableScanSubmission` in the Core repo). Retrying won't
 *   help until an operator configures it, so no retry action is offered.
 * - `error` — anything else that failed (network, 5xx, unexpected).
 *   Retryable, and isolated to this one section (§20) — it never
 *   propagates to break the rest of the page.
 */
export type AsyncSectionState<T> =
  | { status: "loading" }
  | { status: "empty" }
  | { status: "success"; data: T }
  | { status: "unavailable" }
  | { status: "error"; message: string };

export interface AsyncSectionResult<T> {
  state: AsyncSectionState<T>;
  retry: () => void;
}

/**
 * One section's independent data lifecycle. Each call site gets its
 * own `fetcher`, runs in its own `useEffect`, and fails in complete
 * isolation from every other section on the page.
 */
export function useAsyncSection<T>(
  fetcher: () => Promise<T>,
  isEmpty: (data: T) => boolean,
  deps: unknown[],
): AsyncSectionResult<T> {
  const [state, setState] = useState<AsyncSectionState<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });

    fetcher()
      .then((data) => {
        if (cancelled) return;
        setState(isEmpty(data) ? { status: "empty" } : { status: "success", data });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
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

    return () => {
      cancelled = true;
    };
    // `fetcher`/`isEmpty` are recreated per render by design (they close
    // over filter args); `deps` is the caller's explicit, real
    // dependency list — exhaustive-deps would otherwise force an
    // unstable-callback footgun here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, ...deps]);

  return { state, retry };
}
