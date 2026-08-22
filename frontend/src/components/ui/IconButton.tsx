import { forwardRef } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: ReactNode;
  /** Required, not optional: an icon-only button with no accessible
   * name is invisible to a screen reader. */
  "aria-label": string;
  variant?: "ghost" | "secondary";
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ icon, variant = "ghost", className, disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={props.type ?? "button"}
        disabled={disabled}
        className={cn(
          "inline-flex size-9 items-center justify-center rounded-md transition-colors duration-150",
          "disabled:cursor-not-allowed disabled:opacity-60",
          variant === "ghost"
            ? "text-text-secondary hover:bg-surface-secondary hover:text-text"
            : "border border-border bg-surface text-text-secondary hover:bg-surface-secondary hover:text-text",
          className,
        )}
        {...props}
      >
        {icon}
      </button>
    );
  },
);

IconButton.displayName = "IconButton";
