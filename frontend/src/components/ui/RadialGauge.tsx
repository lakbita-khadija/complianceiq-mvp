import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

export interface RadialGaugeProps {
  /** 0–100, or `null` when there is no authoritative value to show —
   * renders a dashed, empty ring rather than a fabricated position. */
  value: number | null;
  size?: number;
  strokeWidth?: number;
  tone?: "primary" | "success" | "warning" | "critical";
  className?: string;
  children?: ReactNode;
}

const TONE_STROKE: Record<NonNullable<RadialGaugeProps["tone"]>, string> = {
  primary: "var(--color-primary)",
  success: "var(--color-success)",
  warning: "var(--color-warning)",
  critical: "var(--color-critical)",
};

/**
 * A single-value ring gauge, hand-built in SVG rather than pulling in a
 * charting library for one shape (§26: avoid unnecessary dependencies).
 * Purely presentational — callers decide the value, tone, and center
 * content; this only draws the ring.
 */
export function RadialGauge({
  value,
  size = 160,
  strokeWidth = 14,
  tone = "primary",
  className,
  children,
}: RadialGaugeProps) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const hasValue = value !== null;
  const clamped = hasValue ? Math.max(0, Math.min(100, value)) : 0;
  const dash = (clamped / 100) * circumference;

  return (
    <div className={cn("relative inline-flex items-center justify-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--color-border)"
          strokeWidth={strokeWidth}
          strokeDasharray={hasValue ? undefined : "4 6"}
        />
        {hasValue && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={TONE_STROKE[tone]}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circumference}`}
            className="transition-[stroke-dasharray] duration-500 ease-out"
          />
        )}
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}
