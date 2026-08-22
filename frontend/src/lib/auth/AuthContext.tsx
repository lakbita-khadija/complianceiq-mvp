import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import { fetchCurrentUser, login as loginRequest } from "@/lib/api/auth";
import { setAccessTokenProvider, setUnauthorizedHandler } from "@/lib/api/client";
import { AuthContext } from "@/lib/auth/context";
import type { Role } from "@/lib/auth/roles";
import { clearSession, readSession, writeSession } from "@/lib/auth/session";
import type { AuthContextValue, AuthStatus, AuthUser } from "@/lib/auth/types";

function toAuthUser(
  identity: Awaited<ReturnType<typeof fetchCurrentUser>>,
  knownEmail: string | null = null,
): AuthUser {
  return {
    subject: identity.subject,
    tenantId: identity.tenant_id,
    roles: identity.roles as Role[],
    authMethod: identity.auth_method,
    expiresAt: identity.expires_at,
    // `GET /auth/me` unconditionally returns `email: null` — verified
    // live against the real backend, not assumed from its schema
    // docstring (which says otherwise). See `lib/auth/session.ts` for
    // the full explanation. A previously known value (from login, or
    // carried across a reload) wins over that null.
    email: identity.email ?? knownEmail,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("bootstrapping");
  const [user, setUser] = useState<AuthUser | null>(null);

  // The token lives in a ref, not just state: `apiClient`'s token
  // provider is a plain closure invoked synchronously on every request,
  // including one fired immediately after `login()` resolves and before
  // React has re-rendered. A ref is readable the instant it's written;
  // state is not.
  const tokenRef = useRef<string | null>(null);
  const expiryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearExpiryTimer = useCallback(() => {
    if (expiryTimerRef.current !== null) {
      clearTimeout(expiryTimerRef.current);
      expiryTimerRef.current = null;
    }
  }, []);

  const resetToUnauthenticated = useCallback(() => {
    clearExpiryTimer();
    clearSession();
    tokenRef.current = null;
    setUser(null);
    setStatus("unauthenticated");
  }, [clearExpiryTimer]);

  // Auto-logout at the moment the token's own expiry passes, for a tab
  // left open — rather than waiting for the next API call to bounce
  // with a 401. Core has no refresh mechanism (expiry is its only
  // revocation control), so there is nothing to renew here; this only
  // makes the client stop *claiming* to be authenticated once the
  // credential backing that claim is dead.
  const scheduleExpiry = useCallback(
    (expiresAtMs: number) => {
      clearExpiryTimer();
      const delay = expiresAtMs - Date.now();
      if (delay <= 0) {
        resetToUnauthenticated();
        return;
      }
      expiryTimerRef.current = setTimeout(resetToUnauthenticated, delay);
    },
    [clearExpiryTimer, resetToUnauthenticated],
  );

  const establishSession = useCallback(
    async (
      accessToken: string,
      expiresAtMs: number,
      email: string | null,
      fallbackUser?: AuthUser,
    ) => {
      tokenRef.current = accessToken;
      writeSession({ accessToken, expiresAt: expiresAtMs, email });
      try {
        const identity = await fetchCurrentUser();
        setUser(toAuthUser(identity, email));
      } catch (error) {
        if (fallbackUser) {
          // `/auth/me` failed immediately after a successful login (a
          // transient blip, not a credentials problem — the token that
          // was just issued is the one this call used). Rather than
          // stranding the user mid-flow, fall back to the identity
          // facts `POST /auth/login` already returned. Both are real
          // backend-issued facts; neither is invented.
          setUser(fallbackUser);
        } else {
          throw error;
        }
      }
      setStatus("authenticated");
      scheduleExpiry(expiresAtMs);
    },
    [scheduleExpiry],
  );

  // Wire this provider into the transport layer AND bootstrap from any
  // session already in sessionStorage — deliberately one effect, not
  // two. Split across separate `useEffect`s, React still runs a
  // component's effects in declaration order within one commit, but
  // that ordering is not something to lean on: verified live, it bit
  // this exact split during development — a first-load `/auth/me` fired
  // from a "bootstrap" effect before a separately-declared "wire the
  // token provider" effect had run, went out with no `Authorization`
  // header, got a real 401, and discarded an otherwise-valid session.
  // One effect removes the ordering dependency entirely: wiring always
  // happens before the fetch that needs it, every time, by construction.
  //
  // `/auth/me` re-verifies rather than trusting the local timestamp —
  // an unexpired `expiresAt` is not proof the token still verifies
  // server-side (Core could have restarted with a new signing key).
  useEffect(() => {
    setAccessTokenProvider(() => tokenRef.current);
    setUnauthorizedHandler(resetToUnauthenticated);

    const stored = readSession();
    if (!stored || stored.expiresAt <= Date.now()) {
      clearSession();
      setStatus("unauthenticated");
    } else {
      tokenRef.current = stored.accessToken;
      fetchCurrentUser()
        .then((identity) => {
          setUser(toAuthUser(identity, stored.email));
          setStatus("authenticated");
          scheduleExpiry(stored.expiresAt);
        })
        .catch(() => {
          resetToUnauthenticated();
        });
    }

    return () => {
      setAccessTokenProvider(null);
      setUnauthorizedHandler(null);
    };
    // Intentionally run once on mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => clearExpiryTimer, [clearExpiryTimer]);

  const login = useCallback(
    async (email: string, password: string) => {
      const response = await loginRequest({ email, password });
      const expiresAtMs = Date.now() + response.expires_in * 1000;
      const fallbackUser: AuthUser = {
        subject: response.user_id,
        tenantId: response.tenant_id,
        roles: response.roles as Role[],
        authMethod: "jwt",
        expiresAt: new Date(expiresAtMs).toISOString(),
        email: response.email,
      };
      await establishSession(response.access_token, expiresAtMs, response.email, fallbackUser);
    },
    [establishSession],
  );

  const logout = useCallback(() => {
    resetToUnauthenticated();
  }, [resetToUnauthenticated]);

  const hasRole = useCallback((role: Role) => user?.roles.includes(role) ?? false, [user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      isAuthenticated: status === "authenticated",
      login,
      logout,
      hasRole,
    }),
    [status, user, login, logout, hasRole],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
