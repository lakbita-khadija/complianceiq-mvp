import { ShieldCheck } from "lucide-react";

import { LoginForm } from "@/components/auth/LoginForm";
import { LoginMarketingPanel } from "@/components/auth/LoginMarketingPanel";

/**
 * The approved premium login experience: a 60/40 split on desktop
 * (`LoginMarketingPanel` / the sign-in card), collapsing to a single,
 * fully usable centered form on tablet and mobile. Gated on `xl`
 * (1280px, Tailwind's min-width breakpoint) rather than `lg` (1024px):
 * §19 lists 1024 under "Tablet" where the panel should be hidden, and
 * 1280 under "Desktop" where it should show — `xl` is the boundary that
 * actually lands the split on the right side of that line.
 */
export function LoginPage() {
  return (
    <div className="grid min-h-screen bg-background xl:grid-cols-[3fr_2fr]">
      <LoginMarketingPanel />

      <div className="flex flex-col items-center justify-center gap-8 px-6 py-12 sm:px-10">
        {/* Compact brand mark, shown only where the marketing panel is
            hidden (below `lg`) so the product identity isn't lost on
            tablet/mobile. */}
        <div className="flex items-center gap-2.5 xl:hidden">
          <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-white">
            <ShieldCheck className="size-5" aria-hidden="true" />
          </div>
          <span className="text-card-title text-text">ComplianceIQ</span>
        </div>

        <LoginForm />
      </div>
    </div>
  );
}
