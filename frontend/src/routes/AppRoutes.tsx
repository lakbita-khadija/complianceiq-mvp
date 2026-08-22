import { Navigate, Route, Routes } from "react-router-dom";

import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { PublicOnlyRoute } from "@/components/auth/PublicOnlyRoute";
import { useAuth } from "@/lib/auth/useAuth";
import { AICopilotPage } from "@/pages/AICopilot/AICopilotPage";
import { CloudPage } from "@/pages/CloudPage";
import { CompliancePage } from "@/pages/Compliance/CompliancePage";
import { FindingsPage } from "@/pages/Findings/FindingsPage";
import { LoginPage } from "@/pages/LoginPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { OverviewPage } from "@/pages/Overview/OverviewPage";
import { ReportsPage } from "@/pages/ReportsPage";
import { RiskPage } from "@/pages/RiskPage";
import { ScansPage } from "@/pages/Scans/ScansPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { ROUTES } from "@/routes/paths";

/** `/` has no page of its own — send an authenticated caller to their
 * workspace and everyone else to sign in. Renders nothing while the
 * bootstrap session check is still in flight, matching `ProtectedRoute`
 * and `PublicOnlyRoute` so there's no third redirect policy to keep in
 * sync with theirs. */
function RootRedirect() {
  const { status } = useAuth();
  if (status === "bootstrapping") return null;
  return <Navigate to={status === "authenticated" ? ROUTES.overview : ROUTES.login} replace />;
}

/**
 * The full route table. `/login` is public-only; every other route is
 * protected. Business routes still render Phase 0's placeholder pages —
 * this phase is authentication, not Findings/Cloud/etc.
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />

      <Route
        path={ROUTES.login}
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />

      <Route
        path={ROUTES.overview}
        element={
          <ProtectedRoute title="Overview">
            <OverviewPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.findings}
        element={
          <ProtectedRoute title="Findings">
            <FindingsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.cloud}
        element={
          <ProtectedRoute title="Cloud">
            <CloudPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.compliance}
        element={
          <ProtectedRoute title="Compliance">
            <CompliancePage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.risk}
        element={
          <ProtectedRoute title="Risk & Attack Paths">
            <RiskPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.scans}
        element={
          <ProtectedRoute title="Scans">
            <ScansPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.reports}
        element={
          <ProtectedRoute title="Reports & History">
            <ReportsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.ai}
        element={
          <ProtectedRoute title="AI Copilot">
            <AICopilotPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.settings}
        element={
          <ProtectedRoute title="Settings">
            <SettingsPage />
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
