import { useCallback, useEffect, useRef, useState } from "react";

import type { AiFindingContract } from "@/lib/api/ai";
import { listFindingsAiContract } from "@/lib/api/findings";

/**
 * Loads the findings the AI Service is able to accept.
 *
 * `omitted` is the honest arithmetic behind the picker's notice: Core's
 * ai-contract list drops inconclusive findings but still reports the
 * unfiltered `total`, so `total - items.length` is exactly how many
 * findings on this page have no verdict to send. Reporting `total` as
 * the count would claim rows the AI Service never received.
 */
export type AiFindingsState =
  | { status: "loading" }
  | { status: "success"; findings: AiFindingContract[]; omitted: number }
  | { status: "empty" }
  | { status: "error"; message: string };

const WINDOW = 50;

export function useAiFindings(): {
  state: AiFindingsState;
  refetch: () => void;
} {
  const [state, setState] = useState<AiFindingsState>({ status: "loading" });
  const [nonce, setNonce] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;

    listFindingsAiContract({ limit: WINDOW, sort: "severity_desc" }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        if (page.items.length === 0) {
          setState({ status: "empty" });
          return;
        }
        setState({
          status: "success",
          findings: page.items,
          omitted: Math.max(0, Math.min(page.total, WINDOW) - page.items.length),
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState({
          status: "error",
          message: "We couldn't retrieve findings for AI analysis.",
        });
      });

    return () => controller.abort();
  }, [nonce]);

  // The loading reset lives here, not in the effect: an effect that
  // synchronously sets state starts a second render for no reason, and
  // the initial state is already `loading`.
  const refetch = useCallback(() => {
    setState({ status: "loading" });
    setNonce((n) => n + 1);
  }, []);

  return { state, refetch };
}
