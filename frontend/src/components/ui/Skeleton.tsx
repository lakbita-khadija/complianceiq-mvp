import { cn } from "@/lib/utils/cn";

export interface SkeletonProps {
  className?: string;
}

/**
 * A pulsing placeholder block for content that hasn't loaded yet.
 * `animate-pulse` is neutralized automatically for
 * `prefers-reduced-motion` users by the global rule in `index.css`.
 */
export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-md bg-surface-secondary", className)}
    />
  );
}
