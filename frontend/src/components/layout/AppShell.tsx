import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import { Header } from "@/components/layout/Header";
import { Sidebar } from "@/components/layout/Sidebar";

export interface AppShellProps {
  title: string;
  children: ReactNode;
}

/**
 * The one application shell — sidebar + header + content. Every
 * protected route renders through this (`ProtectedRoute`), so there is
 * exactly one place that composes them, never a second shell built
 * per-page. Owns the mobile sidebar drawer's open/closed state — the
 * one piece of state `Header` and `Sidebar` both need to agree on.
 */
export function AppShell({ title, children }: AppShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    if (!mobileNavOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileNavOpen(false);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [mobileNavOpen]);

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar mobileOpen={mobileNavOpen} onMobileClose={() => setMobileNavOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header title={title} onMenuClick={() => setMobileNavOpen(true)} />
        <main className="flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
