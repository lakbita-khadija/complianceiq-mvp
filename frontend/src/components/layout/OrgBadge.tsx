import { Building2, ChevronDown } from "lucide-react";
import { useRef, useState } from "react";

import { useClickOutside } from "@/lib/utils/useClickOutside";

/**
 * The tenant context, from `/auth/me`'s `tenant_id` — never a picker.
 * Core has no multi-tenant-per-user model and no switch-tenant
 * operation (§23), so this is deliberately NOT a functioning org
 * switcher despite looking like the reference's dropdown affordance:
 * clicking it opens a read-only confirmation of the one tenant the
 * authenticated session actually has, never a list to choose from.
 */
export function OrgBadge({ tenantId }: { tenantId: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false), open);

  const displayName = tenantId.charAt(0).toUpperCase() + tenantId.slice(1);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        className="flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-1.5 text-label text-text transition-colors duration-150 hover:bg-surface-secondary"
      >
        <Building2 className="size-4 text-text-secondary" aria-hidden="true" />
        {displayName}
        <ChevronDown className="size-3.5 text-muted" aria-hidden="true" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-56 rounded-lg border border-border bg-surface p-3 shadow-lg"
        >
          <p className="text-caption">You are viewing</p>
          <p className="text-card-title text-text">{displayName}</p>
          <p className="text-caption mt-1">
            Tenant switching isn't available — each session is scoped to one organization.
          </p>
        </div>
      )}
    </div>
  );
}
