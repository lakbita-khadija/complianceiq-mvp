import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

export interface DonutSegment {
  label: string;
  value: number;
  /** A CSS color value (a design token var, e.g. `var(--color-primary)`). */
  color: string;
}

export interface DonutChartProps {
  segments: DonutSegment[];
  size?: number;
  strokeWidth?: number;
  className?: string;
  children?: ReactNode;
}

/**
 * A multi-segment donut, hand-built in SVG for the same reason as
 * `RadialGauge` — one shape doesn't justify a charting dependency.
 * Renders nothing (an empty track) when `segments` totals to 0, so an
 * empty state is the caller's job, not a fabricated full ring here.
 */
export function DonutChart({ segments, size = 160, strokeWidth = 20, className, children }: DonutChartProps) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const total = segments.reduce((sum, s) => sum + s.value, 0);

  let offset = 0;
  const arcs = total > 0
    ? segments
        .filter((s) => s.value > 0)
        .map((segment) => {
          const length = (segment.value / total) * circumference;
          const arc = { ...segment, length, offset };
          offset += length;
          return arc;
        })
    : [];

  return (
    <div className={cn("relative inline-flex items-center justify-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--color-border)" strokeWidth={strokeWidth} />
        {arcs.map((arc) => (
          <circle
            key={arc.label}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={arc.color}
            strokeWidth={strokeWidth}
            strokeDasharray={`${arc.length} ${circumference}`}
            strokeDashoffset={-arc.offset}
          />
        ))}
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}
