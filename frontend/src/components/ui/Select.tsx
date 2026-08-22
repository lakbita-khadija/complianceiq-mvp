import { ChevronDown } from "lucide-react";
import { useId } from "react";
import type { SelectHTMLAttributes } from "react";

import { cn } from "@/lib/utils/cn";

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "children"> {
  label: string;
  options: SelectOption[];
  /** Shown as the first option and meaning "no filter". */
  placeholder?: string;
  hideLabel?: boolean;
}

/**
 * A native `<select>` behind product styling. Native on purpose: it
 * gets keyboard behaviour, screen-reader semantics, and the platform's
 * own mobile picker for free — all of which a custom listbox would
 * have to reimplement (and usually reimplements worse).
 */
export function Select({
  label,
  options,
  placeholder,
  hideLabel = true,
  id,
  className,
  ...props
}: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={selectId} className={cn("text-label text-text", hideLabel && "sr-only")}>
        {label}
      </label>
      <div className="relative">
        <select
          id={selectId}
          className={cn(
            "h-9 w-full appearance-none rounded-md border border-border bg-surface pl-3 pr-8 text-body text-text",
            "transition-colors duration-150 hover:border-text-secondary",
            "disabled:cursor-not-allowed disabled:bg-surface-secondary disabled:text-muted",
            className,
          )}
          {...props}
        >
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
