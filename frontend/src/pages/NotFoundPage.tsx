import { Link } from "react-router-dom";

import { PageContainer } from "@/components/layout";
import { ROUTES } from "@/routes/paths";

export function NotFoundPage() {
  return (
    <PageContainer className="flex min-h-screen items-center justify-center text-center">
      <div className="flex flex-col items-center gap-4">
        <p className="text-display text-text">404</p>
        <p className="text-body-secondary">This page doesn't exist.</p>
        <Link
          to={ROUTES.login}
          className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-primary-hover"
        >
          Back to sign in
        </Link>
      </div>
    </PageContainer>
  );
}
