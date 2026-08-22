import { apiClient } from "./client";

/**
 * The real Core contract, field-for-field — verified directly against
 * `presentation/schemas.py` and `presentation/routers/auth.py` in the
 * Core repository, not guessed. Nothing here is invented: no
 * `organizationId`, no `tenantId`, no `role` on the request; the
 * response carries exactly what Core returns and nothing more.
 */

export interface LoginRequestBody {
  email: string;
  password: string;
}

export interface LoginResponseBody {
  access_token: string;
  token_type: string;
  /** Seconds until the token expires. Core's default is 3600 (1 hour);
   * there is no "remember me" concept on the backend that changes this. */
  expires_in: number;
  user_id: string;
  email: string;
  tenant_id: string;
  roles: string[];
}

/** `auth_method` as Core reports it — human session vs. machine key.
 * Only "jwt" is reachable through the login flow this phase implements. */
export type AuthMethod = "jwt" | "api_key";

export interface IdentityResponseBody {
  subject: string;
  tenant_id: string;
  roles: string[];
  auth_method: AuthMethod | (string & {});
  /** ISO 8601 timestamp. */
  expires_at: string;
  /** Present for a human session; null for an API key. */
  email: string | null;
}

const AUTH_PREFIX = "/api/v1/auth";

/**
 * `POST /api/v1/auth/login`. The 401 case (wrong password, unknown
 * address, deactivated account — indistinguishable by design) is
 * suppressed from the global unauthorized handler: it's a normal,
 * locally-handled form outcome, not evidence that a session died.
 */
export function login(body: LoginRequestBody): Promise<LoginResponseBody> {
  return apiClient.post<LoginResponseBody>(`${AUTH_PREFIX}/login`, body, {
    suppressUnauthorizedHandler: true,
  });
}

/** `GET /api/v1/auth/me`. Requires a bearer token — attached
 * automatically once `AuthContext` has registered a token provider. */
export function fetchCurrentUser(): Promise<IdentityResponseBody> {
  return apiClient.get<IdentityResponseBody>(`${AUTH_PREFIX}/me`);
}
