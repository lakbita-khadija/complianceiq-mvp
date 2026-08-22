/**
 * Every route path as a single source of truth — imported by the router
 * itself, and later by nav links (Phase 2 sidebar) and redirects (Phase
 * 1 auth guards), so a path never has to be retyped and re-verified at
 * each call site.
 */
export const ROUTES = {
  login: "/login",
  overview: "/overview",
  findings: "/findings",
  cloud: "/cloud",
  compliance: "/compliance",
  risk: "/risk",
  scans: "/scans",
  reports: "/reports",
  ai: "/ai",
  settings: "/settings",
} as const;

export type RoutePath = (typeof ROUTES)[keyof typeof ROUTES];
