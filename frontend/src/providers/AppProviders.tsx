import type { ReactNode } from "react";
import { BrowserRouter } from "react-router-dom";

import { AuthProvider } from "@/lib/auth/AuthContext";

/**
 * The single composition point for app-wide providers. `AuthProvider`
 * is Phase 1's addition, added here rather than as a second, competing
 * provider tree started somewhere else in the app. Any later
 * data-fetching provider belongs here too.
 */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <BrowserRouter>
      <AuthProvider>{children}</AuthProvider>
    </BrowserRouter>
  );
}
