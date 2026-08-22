import type { ReactNode } from "react";

import { PageContainer } from "@/components/layout/PageContainer";

export interface PlaceholderPageProps {
  title: string;
  description: string;
  icon: ReactNode;
}

/**
 * Shared shell for every business page that Phase 0 stubs out but does
 * not implement (Findings, Cloud, Compliance, ...). Deliberately does
 * not fetch, render fake data, or imply the feature works — it names
 * the screen and says plainly that it's coming, per Phase 0 scope
 * ("prepare the architecture without implementing business
 * functionality").
 */
export function PlaceholderPage({ title, description, icon }: PlaceholderPageProps) {
  return (
    <PageContainer constrained className="flex min-h-[70vh] items-center justify-center">
      <div className="flex max-w-md flex-col items-center gap-4 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-cyan-soft text-cyan">
          {icon}
        </div>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-page-title text-text">{title}</h1>
          <p className="text-body-secondary">{description}</p>
        </div>
        <p className="text-caption">This screen is planned for a later phase.</p>
      </div>
    </PageContainer>
  );
}
