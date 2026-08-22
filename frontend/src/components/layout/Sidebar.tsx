import {
  Cloud,
  FileBarChart2,
  FileCheck2,
  LayoutDashboard,
  ListChecks,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  ScanSearch,
  Settings,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { ComponentType } from "react";
import { Link, useLocation } from "react-router-dom";

import { cn } from "@/lib/utils/cn";
import { ROUTES } from "@/routes/paths";

interface NavItem {
  label: string;
  path: string;
  icon: ComponentType<{ className?: string }>;
}

interface NavSection {
  label: string;
  items: NavItem[];
}

/**
 * The real, product-wide navigation — every route this app already
 * defines (`routes/paths.ts`), grouped exactly as specified. Findings/
 * Cloud/Compliance/etc. still resolve to Phase 0's placeholder pages;
 * linking to them is in scope for Phase 2, implementing them is not.
 */
const NAV_SECTIONS: NavSection[] = [
  { label: "Overview", items: [{ label: "Overview", path: ROUTES.overview, icon: LayoutDashboard }] },
  {
    label: "Security",
    items: [
      { label: "Findings", path: ROUTES.findings, icon: ListChecks },
      { label: "Cloud", path: ROUTES.cloud, icon: Cloud },
      { label: "Risk & Attack Paths", path: ROUTES.risk, icon: Network },
      { label: "Scans", path: ROUTES.scans, icon: ScanSearch },
    ],
  },
  { label: "Compliance", items: [{ label: "Compliance", path: ROUTES.compliance, icon: FileCheck2 }] },
  {
    label: "Insights",
    items: [
      { label: "Reports & History", path: ROUTES.reports, icon: FileBarChart2 },
      { label: "AI Copilot", path: ROUTES.ai, icon: Sparkles },
    ],
  },
  { label: "Admin", items: [{ label: "Settings", path: ROUTES.settings, icon: Settings }] },
];

const COLLAPSE_STORAGE_KEY = "complianceiq.sidebar-collapsed";

export interface SidebarProps {
  /** Whether the off-canvas mobile drawer is open. Ignored at `md`
   * (768px) and up, where the sidebar is always statically visible —
   * verified live at 768px that a full-width static sidebar still
   * leaves the content usable; only below that does it need to become
   * a drawer instead of squeezing content into an unreadable column. */
  mobileOpen: boolean;
  onMobileClose: () => void;
}

export function Sidebar({ mobileOpen, onMobileClose }: SidebarProps) {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_STORAGE_KEY, String(collapsed));
    } catch {
      // A UI preference failing to persist isn't worth surfacing.
    }
  }, [collapsed]);

  return (
    <>
      {mobileOpen && (
        <div
          aria-hidden="true"
          onClick={onMobileClose}
          className="fixed inset-0 z-40 bg-text/40 md:hidden"
        />
      )}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex h-screen w-64 shrink-0 flex-col border-r border-border bg-surface transition-transform duration-200",
          "md:static md:translate-x-0 md:transition-[width]",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
          collapsed && "md:w-[76px]",
        )}
      >
        <div className={cn("flex items-center gap-2.5 px-5 py-5", collapsed && "md:justify-center md:px-0")}>
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-white">
            <ShieldCheck className="size-4.5" aria-hidden="true" />
          </div>
          {!collapsed && <span className="text-card-title text-text">ComplianceIQ</span>}
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-2" aria-label="Primary">
          {NAV_SECTIONS.map((section) => (
            <div key={section.label} className="mb-4">
              {!collapsed && (
                <p className="px-2.5 pb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                  {section.label}
                </p>
              )}
              <ul className="flex flex-col gap-0.5">
                {section.items.map((item) => {
                  const active = location.pathname === item.path;
                  const Icon = item.icon;
                  return (
                    <li key={item.path}>
                      <Link
                        to={item.path}
                        onClick={onMobileClose}
                        aria-current={active ? "page" : undefined}
                        aria-label={item.label}
                        title={collapsed ? item.label : undefined}
                        className={cn(
                          "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-body transition-colors duration-150",
                          collapsed && "md:justify-center md:px-0",
                          active
                            ? "bg-cyan-soft font-medium text-primary"
                            : "text-text-secondary hover:bg-surface-secondary hover:text-text",
                        )}
                      >
                        <Icon className="size-4.5 shrink-0" aria-hidden="true" />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="hidden border-t border-border p-3 md:block">
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={cn(
              "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-caption text-text-secondary transition-colors duration-150 hover:bg-surface-secondary hover:text-text",
              collapsed && "justify-center",
            )}
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
            {!collapsed && <span>Collapse</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
