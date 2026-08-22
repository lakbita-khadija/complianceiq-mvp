import { useCallback, useEffect, useRef, useState } from "react";

import { AiNotConfiguredError } from "@/lib/api/ai";
import { ApiError, NetworkError } from "@/lib/api/errors";

/**
 * The async state of one AI capability invocation.
 *
 * `running` carries a `phase` so the UI can name what is happening —
 * retrieval, then generation. Those phases are the service's real
 * pipeline stages, but the service does not stream progress, so the
 * transition is driven by elapsed time and the component says
 * "Retrieving sources… / Generating…" rather than pretending to observe
 * the backend. Nothing here fakes token-by-token output.
 */
export type AiTaskState<T> =
  | { status: "idle" }
  | { status: "running"; phase: "retrieving" | "generating" }
  | { status: "success"; data: T }
  | { status: "unconfigured" }
  | { status: "error"; message: string; retryable: boolean };

/** How long the UI shows "Retrieving sources…" before moving to
 * "Generating…". Retrieval is the fast stage; generation dominates. */
const RETRIEVAL_PHASE_MS = 1200;

export interface AiTask<TArgs extends unknown[], TResult> {
  state: AiTaskState<TResult>;
  run: (...args: TArgs) => void;
  reset: () => void;
}

/**
 * Runs one AI request with cancellation.
 *
 * A new invocation aborts the one in flight, and unmounting aborts too,
 * so a slow generation cannot land on a page the user has left. Errors
 * are mapped to client-safe copy here: no status code, correlation id,
 * stack or backend detail reaches the screen.
 */
export function useAiTask<TArgs extends unknown[], TResult>(
  fn: (...args: [...TArgs, AbortSignal | undefined]) => Promise<TResult>,
): AiTask<TArgs, TResult> {
  const [state, setState] = useState<AiTaskState<TResult>>({ status: "idle" });
  const abortRef = useRef<AbortController | null>(null);
  const phaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Latest-callback ref, synced after commit rather than during render:
  // `run` is only ever called from an event handler, so it always sees
  // the committed value. Call sites may pass an inline async function
  // (the report draft composes two requests), so this cannot assume a
  // stable identity.
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });

  const cleanup = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (phaseTimerRef.current !== null) {
      clearTimeout(phaseTimerRef.current);
      phaseTimerRef.current = null;
    }
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const run = useCallback(
    (...args: TArgs) => {
      cleanup();
      const controller = new AbortController();
      abortRef.current = controller;

      setState({ status: "running", phase: "retrieving" });
      phaseTimerRef.current = setTimeout(() => {
        setState((prev) =>
          prev.status === "running" ? { status: "running", phase: "generating" } : prev,
        );
      }, RETRIEVAL_PHASE_MS);

      void fnRef
        .current(...args, controller.signal)
        .then((data) => {
          if (controller.signal.aborted) return;
          setState({ status: "success", data });
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          setState(toErrorState(error));
        })
        .finally(() => {
          if (phaseTimerRef.current !== null) {
            clearTimeout(phaseTimerRef.current);
            phaseTimerRef.current = null;
          }
        });
    },
    [cleanup],
  );

  const reset = useCallback(() => {
    cleanup();
    setState({ status: "idle" });
  }, [cleanup]);

  return { state, run, reset };
}

/**
 * Map a thrown value to what the user is allowed to see.
 *
 * Each branch is a distinct real condition with a distinct remedy, so
 * they get distinct copy — an AI service that rejected the session is a
 * deployment problem, not a reason to make the analyst retry forever.
 */
function toErrorState<T>(error: unknown): AiTaskState<T> {
  if (error instanceof AiNotConfiguredError) return { status: "unconfigured" };

  if (error instanceof NetworkError) {
    return {
      status: "error",
      message:
        "Unable to reach the AI Service. It may be offline, or it may not permit requests from this origin.",
      retryable: true,
    };
  }

  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403) {
      return {
        status: "error",
        // Deliberately not a logout: a 401 here means the AI Service
        // rejected the token, which is usually its own issuer/audience
        // misconfiguration and says nothing about the Core session.
        message: "The AI Service did not accept this session. Please contact your administrator.",
        retryable: false,
      };
    }
    if (error.status === 422) {
      return {
        status: "error",
        message: "The AI Service could not accept this request.",
        retryable: false,
      };
    }
    if (error.status === 429) {
      return {
        status: "error",
        message: "The AI Service is rate-limited right now. Try again shortly.",
        retryable: true,
      };
    }
    return {
      status: "error",
      message: "The AI Service could not complete this request.",
      retryable: true,
    };
  }

  return { status: "error", message: "Something went wrong generating this response.", retryable: true };
}
