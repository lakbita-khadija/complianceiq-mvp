import { type ApiErrorBody, ApiError, NetworkError } from "./errors";

/**
 * Base URL of the Core API. Configurable via `VITE_API_BASE_URL`
 * (see `.env.example`) — never hardcoded, per Phase 0 scope.
 */
const BASE_URL = import.meta.env.VITE_API_BASE_URL.replace(/\/+$/, "");

/**
 * Base URL of the AI Service, which is a SEPARATE deployment from Core
 * (see `docs/ai-service-cors-handoff.md`). Optional: when it is unset
 * the AI features report themselves unavailable rather than guessing an
 * origin — an AI service is not required to run ComplianceIQ.
 */
export const AI_BASE_URL: string | null =
  import.meta.env.VITE_AI_API_BASE_URL?.replace(/\/+$/, "") || null;

export interface RequestOptions {
  /** Query parameters. `undefined`/`null` values are omitted. */
  query?: Record<string, string | number | boolean | undefined | null>;
  /** Extra headers layered on top of the defaults. */
  headers?: HeadersInit;
  /** For request cancellation — pass an `AbortController.signal`. */
  signal?: AbortSignal;
  /**
   * Skip the global 401 handler for this one call. Used exactly once,
   * by `POST /auth/login`: a wrong password there is an expected,
   * locally-handled outcome (invalid credentials on the form), not a
   * signal that an existing session died — the two must not be
   * conflated or a failed login attempt would also nuke any session the
   * tab already had.
   */
  suppressUnauthorizedHandler?: boolean;
  /**
   * Override the origin for this one call. Used only by the AI Service
   * module: it is a second deployment with its own base URL, but the
   * same bearer token, the same error envelope and the same abort
   * semantics — so it reuses this client rather than duplicating one.
   */
  baseUrl?: string;
}

/**
 * Where the current access token comes from, and what happens when the
 * server says it's no longer good. Both are `null` until the auth layer
 * (Phase 1, `lib/auth/AuthContext.tsx`) registers them on startup —
 * before that, every request is simply unauthenticated, which is the
 * correct behaviour for Phase 0's placeholder pages.
 *
 * A setter pair rather than importing the auth module directly: this
 * file must not depend on React or on `lib/auth`, and the auth module
 * already depends on this one to make requests. A direct import either
 * way would be circular.
 */
let getAccessToken: (() => string | null) | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAccessTokenProvider(fn: (() => string | null) | null): void {
  getAccessToken = fn;
}

export function setUnauthorizedHandler(fn: (() => void) | null): void {
  onUnauthorized = fn;
}

function buildUrl(path: string, query?: RequestOptions["query"], baseUrl?: string): string {
  const url = new URL(`${baseUrl ?? BASE_URL}${path.startsWith("/") ? path : `/${path}`}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

/**
 * Parse a non-2xx response into an `ApiError`. Defensive: a body that
 * isn't the documented envelope (a proxy's own error page, an
 * unhandled 5xx from infrastructure in front of Core) still produces a
 * usable `ApiError` instead of an unhandled parse exception.
 */
async function toApiError(response: Response): Promise<ApiError> {
  let body: ApiErrorBody = {
    code: "internal_error",
    message: "An unexpected error occurred.",
  };
  try {
    const parsed = (await response.json()) as { error?: Partial<ApiErrorBody> };
    if (parsed?.error?.code && parsed.error.message) {
      body = parsed.error as ApiErrorBody;
    }
  } catch {
    // Response body wasn't JSON (or was empty) — fall back to the
    // generic body above rather than throwing a parse error out of an
    // error-handling path.
  }
  return new ApiError(response.status, body);
}

/**
 * The one place an HTTP request to Core is made. Every call site goes
 * through this, so response parsing, error normalization, and
 * authentication headers stay in a single spot instead of being
 * repeated per page.
 *
 * The bearer token (when a provider is registered) rides on every
 * request as `Authorization: Bearer <token>`, and an explicit `headers`
 * override — none exists today, but the shape allows one — still wins,
 * since it is spread after.
 */
async function request<TResponse>(
  method: "GET" | "POST" | "DELETE",
  path: string,
  options: RequestOptions & { body?: unknown } = {},
): Promise<TResponse> {
  const { query, headers, signal, body, suppressUnauthorizedHandler, baseUrl } = options;
  const token = getAccessToken?.();

  let response: Response;
  try {
    response = await fetch(buildUrl(path, query, baseUrl), {
      method,
      signal,
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (cause) {
    // fetch() itself rejected: no response was ever received. Let a
    // deliberate abort propagate as-is (isAbortError) rather than
    // masking it as a network failure.
    if (cause instanceof DOMException && cause.name === "AbortError") {
      throw cause;
    }
    throw new NetworkError(
      "Unable to connect to ComplianceIQ. Please check your connection and try again.",
      cause,
    );
  }

  if (!response.ok) {
    const error = await toApiError(response);
    if (error.status === 401 && !suppressUnauthorizedHandler) {
      onUnauthorized?.();
    }
    throw error;
  }

  if (response.status === 204) {
    return undefined as TResponse;
  }

  return (await response.json()) as TResponse;
}

export const apiClient = {
  get: <T>(path: string, options?: RequestOptions) => request<T>("GET", path, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>("POST", path, { ...options, body }),
  delete: <T>(path: string, options?: RequestOptions) => request<T>("DELETE", path, options),
};
