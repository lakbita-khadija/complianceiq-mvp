import type { Role } from "@/lib/auth/roles";

export interface AuthUser {
  /** `sub` from the token — the user's id for a human session. */
  subject: string;
  tenantId: string;
  roles: Role[];
  authMethod: string;
  /** ISO 8601. */
  expiresAt: string;
  /** Null for a machine credential; always present for the login flow
   * this phase implements. */
  email: string | null;
}

export type AuthStatus = "bootstrapping" | "authenticated" | "unauthenticated";

export interface AuthContextValue {
  status: AuthStatus;
  /** The `/auth/me` identity — the single source of truth for who is
   * signed in, their role(s), and their tenant. `null` until
   * authenticated. */
  user: AuthUser | null;
  isAuthenticated: boolean;
  /** Throws `ApiError` / `NetworkError` on failure — classify with
   * `classifyLoginError` to render the right message. Resolves only
   * once the post-login `/auth/me` identity has been established (or a
   * documented fallback has been used — see `AuthContext.tsx`). */
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  hasRole: (role: Role) => boolean;
}
