import { forwardRef, useId } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  /** Visually hide the label while keeping it in the accessibility tree. */
  hideLabel?: boolean;
  error?: string;
  helperText?: string;
  rightAdornment?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    { label, hideLabel = false, error, helperText, rightAdornment, id, className, ...props },
    ref,
  ) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const errorId = `${inputId}-error`;
    const helperId = `${inputId}-helper`;
    const describedBy = error ? errorId : helperText ? helperId : undefined;

    return (
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={inputId}
          className={cn("text-label text-text", hideLabel && "sr-only")}
        >
          {label}
        </label>
        <div className="relative flex items-center">
          <input
            ref={ref}
            id={inputId}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={describedBy}
            className={cn(
              "h-11 w-full rounded-md border border-border bg-surface px-3 text-body text-text",
              "placeholder:text-muted",
              "transition-colors duration-150",
              "hover:border-text-secondary",
              "disabled:cursor-not-allowed disabled:bg-surface-secondary disabled:text-muted",
              error && "border-critical hover:border-critical",
              rightAdornment && "pr-11",
              className,
            )}
            {...props}
          />
          {rightAdornment && (
            <div className="absolute right-1.5 flex items-center">{rightAdornment}</div>
          )}
        </div>
        {error ? (
          <p id={errorId} role="alert" className="text-caption text-critical">
            {error}
          </p>
        ) : helperText ? (
          <p id={helperId} className="text-caption">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  },
);

Input.displayName = "Input";
