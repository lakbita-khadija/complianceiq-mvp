import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";

import { AppShell } from "@/components/layout/AppShell";
import { Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth/useAuth";
import { ROUTES } from "@/routes/paths";

export interface ProtectedRouteProps {
  title: string;
  children: ReactNode;
}

/**
 * Guards every non-login route. Three states, and only one of them
 * redirects:
 *
 * - `bootstrapping` — still verifying a possible existing session
 *   (`GET /auth/me` in flight). Shows a spinner rather than redirecting,
 *   so a page reload on `/findings` with a valid session doesn't flash
 *   the login page before bouncing back.
 * - `unauthenticated` — redirect to `/login`, remembering where the
 *   caller was headed (`state.from`) so a future "redirect back after
 *   login" doesn't need this component touched again.
 * - `authenticated` — render the page inside the real application shell
 *   (`AppShell`, Phase 2) — replacing Phase 1's `AuthStatusBar`
 *   placeholder, exactly as that component's own comment anticipated
 *   ("Phase 2's sidebar/nav owns that").
 */
export function ProtectedRoute({ title, children }: ProtectedRouteProps) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === "bootstrapping") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Spinner size="lg" label="Checking your session" />
      </div>
    );
  }

  if (status === "unauthenticated") {
    return <Navigate to={ROUTES.login} replace state={{ from: location }} />;
  }

  return <AppShell title={title}>{children}</AppShell>;
}
