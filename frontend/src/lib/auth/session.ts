/**
 * Client-side session persistence.
 *
 * `sessionStorage`, not `localStorage`. Two reasons, both driven by
 * what the backend actually does:
 *
 * 1. There is no "remember me" or refresh-token mechanism on Core — a
 *    token's maximum lifetime is 24h, its default is 1h, and expiry is
 *    the *only* revocation mechanism (see `infrastructure/auth/jwt_tokens.py`
 *    in the Core repo). A session that outlives the browser tab would
 *    misrepresent a capability the backend does not have.
 * 2. `sessionStorage` clears when the tab closes, which is the closest
 *    client-side approximation of "the session ends with the token"
 *    available without the backend setting an httpOnly cookie — which
 *    it does not do today (login returns a JSON body, not `Set-Cookie`).
 *
 * Neither storage is safe from a successful XSS attack — that is true
 * of any JS-reachable storage, `sessionStorage` included, and is not a
 * gap this phase can close from the frontend alone. What `sessionStorage`
 * does buy over `localStorage` is not silently outliving the tab and
 * not being shared across tabs/origins-in-the-clear beyond that.
 */

const STORAGE_KEY = "complianceiq.session";

export interface StoredSession {
  accessToken: string;
  /** Epoch milliseconds. */
  expiresAt: number;
  /**
   * From `POST /auth/login`'s response, kept because `GET /auth/me`
   * cannot supply it: verified live against the real backend, `/auth/me`
   * unconditionally returns `email: null` for every auth method — see
   * `presentation/routers/auth.py`'s `me()`, which hardcodes `email=None`
   * rather than re-reading the user (a deliberate cost tradeoff, not a
   * bug). `/auth/me` is still the source of truth for role/tenant/
   * subject; this one field has to come from login instead, or a reload
   * would blank out an email the backend already gave us once.
   */
  email: string | null;
}

export function readSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (typeof parsed.accessToken !== "string" || typeof parsed.expiresAt !== "number") {
      return null;
    }
    return {
      accessToken: parsed.accessToken,
      expiresAt: parsed.expiresAt,
      email: typeof parsed.email === "string" ? parsed.email : null,
    };
  } catch {
    // Corrupt or inaccessible storage (private browsing, quota) is the
    // same as "no session" — never throw out of a read.
    return null;
  }
}

export function writeSession(session: StoredSession): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Storage unavailable: the session simply won't survive a reload.
    // Not fatal — the in-memory auth state still works for this tab
    // load.
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to do if storage itself is unavailable.
  }
}
