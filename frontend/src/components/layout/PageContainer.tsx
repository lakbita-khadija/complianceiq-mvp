import type { HTMLAttributes } from "react";

import { cn } from "@/lib/utils/cn";

export interface PageContainerProps extends HTMLAttributes<HTMLDivElement> {
  /** Cap the content width for very wide (1440px+) viewports. Off by
   * default for screens (findings tables, graphs) that want to use the
   * full available width. */
  constrained?: boolean;
}

/**
 * The one place page horizontal padding and max-width live. A future
 * page composes this once at its root instead of repeating the
 * responsive padding scale itself.
 */
export function PageContainer({
  constrained = false,
  className,
  children,
  ...props
}: PageContainerProps) {
  return (
    <div
      className={cn(
        "w-full px-4 py-6 sm:px-6 lg:px-8",
        constrained && "mx-auto max-w-7xl",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
