/**
 * Error shapes for the ComplianceIQ Core API.
 *
 * The backend's error envelope (verified against the running service,
 * see `docs/integration/ai-service-integration.md` §8 in the Core repo)
 * is always:
 *
 *   { "error": { "code", "message", "correlation_id", "details" } }
 *
 * `code` is the stable, documented contract — branch on it. `message` is
 * for humans and may be reworded, so it is never used for control flow.
 */

/**
 * The `code` values the Core API currently documents. Typed as an open
 * union (not a closed enum): the backend's own invariant is that
 * additive changes — including new error codes — must not break a
 * client that ignores what it doesn't recognize, so an unknown string
 * is a valid, if unhandled, `ApiErrorCode`.
 */
export type ApiErrorCode =
  | "authentication_error"
  | "authorization_error"
  | "not_found"
  | "validation_error"
  | "invalid_filter"
  | "scan_conflict"
  | "service_unavailable"
  | "internal_error"
  | (string & {});

export interface ApiErrorBody {
  code: ApiErrorCode;
  message: string;
  correlation_id?: string;
  details?: Record<string, unknown>;
}

/**
 * The request reached the server and the server answered with a non-2xx
 * status carrying the standard error envelope (or something close enough
 * to it to parse defensively — see `client.ts`).
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly correlationId?: string;
  readonly details?: Record<string, unknown>;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.name = "ApiError";
    this.status = status;
    this.code = body.code;
    this.correlationId = body.correlation_id;
    this.details = body.details;
  }

  get isAuthenticationError(): boolean {
    return this.status === 401;
  }

  get isAuthorizationError(): boolean {
    return this.status === 403;
  }

  get isNotFound(): boolean {
    return this.status === 404;
  }

  get isValidationError(): boolean {
    return this.status === 422;
  }
}

/**
 * The request never got a response: offline, DNS failure, connection
 * refused, CORS rejection, or a client-side abort/timeout. Distinguished
 * from `ApiError` because the correct user-facing message is different
 * ("check your connection", not "invalid request") and there is no
 * `correlation_id` to show — the server never saw the request.
 */
export class NetworkError extends Error {
  readonly cause?: unknown;

  constructor(message = "Unable to reach the server.", cause?: unknown) {
    super(message);
    this.name = "NetworkError";
    this.cause = cause;
  }
}

/** True for a request explicitly aborted (e.g. via `AbortController`), as
 * opposed to a genuine network failure — callers usually want to treat a
 * deliberate cancellation as "no error" rather than showing a message. */
export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
