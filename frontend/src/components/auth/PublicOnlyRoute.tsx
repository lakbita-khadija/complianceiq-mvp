import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";

import { useAuth } from "@/lib/auth/useAuth";
import { ROUTES } from "@/routes/paths";

/**
 * Guards `/login`. An already-authenticated caller who lands here (a
 * bookmark, a back-button press) goes straight to `/overview` instead
 * of being shown the login form again — the mirror of `ProtectedRoute`.
 * While bootstrapping, render nothing yet rather than flashing the
 * login form for a session that turns out to exist.
 */
export function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const { status } = useAuth();

  if (status === "bootstrapping") {
    return null;
  }

  if (status === "authenticated") {
    return <Navigate to={ROUTES.overview} replace />;
  }

  return <>{children}</>;
}
