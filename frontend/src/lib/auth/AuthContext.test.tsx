import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as authApi from "@/lib/api/auth";
import { AuthProvider } from "@/lib/auth/AuthContext";
import { useAuth } from "@/lib/auth/useAuth";

/**
 * Phase 1.1, §2: `GET /auth/me` legitimately returns `email: null` for
 * every auth method (verified live against the real backend router,
 * which hardcodes `email=None` rather than re-reading the user — see
 * `lib/auth/session.ts`). This is the focused regression test for the
 * one required behaviour: a known email, once learned from
 * `POST /auth/login`, must survive both the immediately-following
 * `/auth/me` call and a later page reload, without ever being invented
 * when neither source actually has it.
 *
 * `@/lib/api/auth` is mocked at the module boundary — the two functions
 * that talk to Core — rather than mocking `fetch`, so this test exercises
 * the real `AuthContext` merge logic against a controlled contract shape.
 */

vi.mock("@/lib/api/auth", () => ({
  login: vi.fn(),
  fetchCurrentUser: vi.fn(),
}));

const mockedLogin = vi.mocked(authApi.login);
const mockedFetchCurrentUser = vi.mocked(authApi.fetchCurrentUser);

function Consumer() {
  const { status, user, login } = useAuth();
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="email">{user?.email ?? ""}</span>
      <button onClick={() => void login("user@acme.example", "password123")}>Sign in</button>
    </div>
  );
}

async function renderAndWaitForUnauthenticated() {
  render(
    <AuthProvider>
      <Consumer />
    </AuthProvider>,
  );
  await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("unauthenticated"));
}

beforeEach(() => {
  sessionStorage.clear();
  mockedLogin.mockReset();
  mockedFetchCurrentUser.mockReset();
});

afterEach(() => {
  sessionStorage.clear();
});

describe("AuthContext — /auth/me email=null handling", () => {
  it("preserves the login email when /auth/me returns null", async () => {
    mockedLogin.mockResolvedValue({
      access_token: "token-1",
      token_type: "Bearer",
      expires_in: 3600,
      user_id: "user-1",
      email: "user@acme.example",
      tenant_id: "acme",
      roles: ["reader"],
    });
    mockedFetchCurrentUser.mockResolvedValue({
      subject: "user-1",
      tenant_id: "acme",
      roles: ["reader"],
      auth_method: "jwt",
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      email: null, // the real, documented backend behaviour
    });

    await renderAndWaitForUnauthenticated();
    act(() => screen.getByRole("button", { name: "Sign in" }).click());

    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("authenticated"));
    expect(screen.getByTestId("email").textContent).toBe("user@acme.example");

    // The known email also made it into the persisted session, so a
    // reload has something to fall back on too.
    const stored = JSON.parse(sessionStorage.getItem("complianceiq.session") ?? "{}");
    expect(stored.email).toBe("user@acme.example");
  });

  it("prefers /auth/me's email when it actually provides one", async () => {
    mockedLogin.mockResolvedValue({
      access_token: "token-2",
      token_type: "Bearer",
      expires_in: 3600,
      user_id: "user-2",
      email: "login-time@acme.example",
      tenant_id: "acme",
      roles: ["reader"],
    });
    mockedFetchCurrentUser.mockResolvedValue({
      subject: "user-2",
      tenant_id: "acme",
      roles: ["reader"],
      auth_method: "jwt",
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      email: "authoritative@acme.example",
    });

    await renderAndWaitForUnauthenticated();
    act(() => screen.getByRole("button", { name: "Sign in" }).click());

    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("authenticated"));
    // Never invented, never stale-preferred: when /auth/me DOES answer,
    // it's still the authoritative source per §2/§3.
    expect(screen.getByTestId("email").textContent).toBe("authoritative@acme.example");
  });

  it("survives a reload: a stored email fills in for /auth/me's null on bootstrap", async () => {
    sessionStorage.setItem(
      "complianceiq.session",
      JSON.stringify({
        accessToken: "stored-token",
        expiresAt: Date.now() + 3600_000,
        email: "known@acme.example",
      }),
    );
    mockedFetchCurrentUser.mockResolvedValue({
      subject: "user-1",
      tenant_id: "acme",
      roles: ["reader", "admin"],
      auth_method: "jwt",
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      email: null,
    });

    render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("authenticated"));
    expect(screen.getByTestId("email").textContent).toBe("known@acme.example");
    expect(mockedLogin).not.toHaveBeenCalled(); // bootstrap never re-logs-in
  });
});
