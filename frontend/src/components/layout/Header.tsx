import { Bell, Menu, Search } from "lucide-react";

import { OrgBadge } from "@/components/layout/OrgBadge";
import { UserMenu } from "@/components/layout/UserMenu";
import { Tooltip } from "@/components/ui";
import { useAuth } from "@/lib/auth/useAuth";

export interface HeaderProps {
  /** The current page's title, shown where the reference's
   * breadcrumb/page-title sits. */
  title: string;
  /** Opens the mobile sidebar drawer. The button itself is `md:hidden`
   * — the sidebar is static at `md` and up, so there's nothing to open. */
  onMenuClick: () => void;
}

/**
 * Search and notifications are rendered `disabled`, not wired to
 * anything: Core exposes no search endpoint and no notifications
 * endpoint (verified against the full API surface — see the Phase 2
 * report's backend audit). A live-looking control that silently does
 * nothing would be worse than an honestly inert one — see §4/§9.
 */
export function Header({ title, onMenuClick }: HeaderProps) {
  const { user } = useAuth();

  return (
    <header className="flex h-16 shrink-0 items-center gap-4 border-b border-border bg-surface px-4 sm:px-6">
      <button
        type="button"
        onClick={onMenuClick}
        aria-label="Open navigation menu"
        className="flex size-9 shrink-0 items-center justify-center rounded-md text-text-secondary hover:bg-surface-secondary hover:text-text md:hidden"
      >
        <Menu className="size-5" aria-hidden="true" />
      </button>
      <h1 className="truncate text-section-title text-text">{title}</h1>

      {/* Decorative and inert (no search endpoint exists) — hidden below
          `md` rather than squeezed, since it has nothing to lose by not
          being there next to the hamburger button and page title. */}
      <div className="ml-4 hidden flex-1 md:block">
        <Tooltip content="Search is not available yet">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              type="search"
              placeholder="Search anything..."
              disabled
              aria-label="Search (not yet available)"
              className="h-9 w-full cursor-not-allowed rounded-md border border-border bg-surface-secondary/60 pl-9 pr-14 text-body text-muted placeholder:text-muted"
            />
            <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-border bg-surface px-1.5 py-0.5 text-caption text-muted">
              ⌘K
            </kbd>
          </div>
        </Tooltip>
      </div>

      {/* `ml-auto` rather than relying on the search spacer above (which
          is hidden below `md`) so this cluster stays right-aligned at
          every width. */}
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <Tooltip content="Notifications are not available yet">
          <button
            type="button"
            disabled
            aria-label="Notifications (not yet available)"
            className="flex size-9 cursor-not-allowed items-center justify-center rounded-md text-muted"
          >
            <Bell className="size-4.5" aria-hidden="true" />
          </button>
        </Tooltip>

        {user && <OrgBadge tenantId={user.tenantId} />}
        <UserMenu />
      </div>
    </header>
  );
}
