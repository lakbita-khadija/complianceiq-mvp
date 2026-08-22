import { ApiError, NetworkError } from "@/lib/api/errors";

/**
 * The auth states this phase's login form actually needs to
 * distinguish, each mapped from a real backend response — nothing
 * guessed:
 *
 * - `invalid_credentials` — 401 `authentication_error`. Covers wrong
 *   password, unknown email, and a deactivated account alike: Core's
 *   `AuthenticateUser` deliberately returns the identical response for
 *   all three (see `application/identity/authenticate.py`) so a client
 *   cannot use this endpoint to enumerate valid addresses. The frontend
 *   must not try to be smarter than the backend here.
 * - `disabled` — 503 `service_unavailable`. Not a "your account is
 *   disabled" state (the backend never says that, for the reason
 *   above) — it's what Core returns when a deployment hasn't wired
 *   authentication at all (`presentation/routers/auth.py`'s
 *   `_use_case` helper). A real, reachable backend state, distinct from
 *   both "wrong password" and "can't reach the server".
 * - `network` — the request never reached a server at all.
 * - `unexpected` — anything else (500, an unrecognized 422, ...).
 */
export type LoginErrorKind = "invalid_credentials" | "network" | "disabled" | "unexpected";

export function classifyLoginError(error: unknown): LoginErrorKind {
  if (error instanceof NetworkError) return "network";
  if (error instanceof ApiError) {
    if (error.status === 401) return "invalid_credentials";
    if (error.status === 503) return "disabled";
    return "unexpected";
  }
  return "unexpected";
}

export interface LoginErrorMessage {
  title: string;
  description: string;
}

export const LOGIN_ERROR_MESSAGES: Record<LoginErrorKind, LoginErrorMessage> = {
  invalid_credentials: {
    title: "Invalid email or password.",
    description: "Please verify your credentials and try again.",
  },
  network: {
    title: "Unable to connect to ComplianceIQ.",
    description: "Please check your connection and try again.",
  },
  disabled: {
    title: "Sign-in is currently unavailable.",
    description: "This deployment has not configured authentication. Please contact your administrator.",
  },
  unexpected: {
    title: "Something went wrong.",
    description: "Please try again.",
  },
};
