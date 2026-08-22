import { useId } from "react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

export interface TooltipProps {
  content: string;
  children: ReactNode;
  side?: "top" | "bottom";
  className?: string;
}

/**
 * A deliberately simple foundation: CSS-only, shown on hover and on
 * keyboard focus (`group-focus-within`) alike, anchored above or below
 * its trigger. No collision detection or portal — if a future screen
 * needs smart positioning near a viewport edge, that is a real,
 * concrete need to build against rather than a speculative one to
 * guess at now.
 */
export function Tooltip({ content, children, side = "top", className }: TooltipProps) {
  const id = useId();

  return (
    <span className={cn("group relative inline-flex", className)}>
      <span aria-describedby={id} className="inline-flex">
        {children}
      </span>
      <span
        id={id}
        role="tooltip"
        className={cn(
          "pointer-events-none absolute left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-md bg-text px-2 py-1 text-caption text-white opacity-0 shadow-md transition-opacity duration-150",
          "group-hover:opacity-100 group-focus-within:opacity-100",
          side === "top" ? "bottom-full mb-2" : "top-full mt-2",
        )}
      >
        {content}
      </span>
    </span>
  );
}
