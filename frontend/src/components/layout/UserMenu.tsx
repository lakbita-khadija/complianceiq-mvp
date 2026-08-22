import { LogOut } from "lucide-react";
import { useRef, useState } from "react";

import { useAuth } from "@/lib/auth/useAuth";
import { useClickOutside } from "@/lib/utils/useClickOutside";

function initialsFor(subject: string, email: string | null): string {
  const source = email ?? subject;
  const local = source.split("@")[0] ?? source;
  const parts = local.split(/[.\-_\s]+/).filter(Boolean);
  const initials = parts.length >= 2 ? parts[0]![0] + parts[1]![0] : local.slice(0, 2);
  return initials.toUpperCase();
}

/** Avatar + menu, driven entirely by the real `/auth/me` identity
 * already held in `AuthContext` — no new auth logic, just a UI for
 * what Phase 1 already established. "Sign out" calls the same
 * `logout()` Phase 1 built and verified. */
export function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false), open);

  if (!user) return null;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label="Account menu"
        className="flex size-9 items-center justify-center rounded-full bg-primary text-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
      >
        {initialsFor(user.subject, user.email)}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-64 rounded-lg border border-border bg-surface p-1.5 shadow-lg"
        >
          <div className="px-2.5 py-2">
            {user.email && <p className="text-label text-text">{user.email}</p>}
            <div className="mt-1 flex flex-wrap gap-1">
              {user.roles.map((role) => (
                <span
                  key={role}
                  className="rounded-full bg-cyan-soft px-2 py-0.5 text-caption font-medium text-cyan"
                >
                  {role}
                </span>
              ))}
            </div>
          </div>
          <div className="my-1 h-px bg-border" />
          <button
            type="button"
            onClick={logout}
            role="menuitem"
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-body text-critical transition-colors duration-150 hover:bg-critical/5"
          >
            <LogOut className="size-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
