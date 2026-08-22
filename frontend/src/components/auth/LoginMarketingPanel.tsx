import { AlertTriangle, Cloud, FileCheck2, Server, ShieldCheck } from "lucide-react";
import type { ComponentType } from "react";

import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

/**
 * The approved left-panel visual identity: brand, hero copy, an
 * abstract "layered dashboard" collage, and a decorative metrics row.
 *
 * Every value on this panel — the floating card labels and every
 * metric number — is a hardcoded marketing element, not tenant data.
 * Nothing here calls the API; that is deliberate (Phase 1 §6/§7): this
 * panel exists before authentication, has no tenant to show data for,
 * and must never imply otherwise.
 */

interface FloatingCard {
  icon: ComponentType<{ className?: string }>;
  label: string;
  className: string;
}

const FLOATING_CARDS: FloatingCard[] = [
  { icon: Cloud, label: "Cloud", className: "left-2 top-4 rotate-[-4deg]" },
  { icon: Server, label: "Resources", className: "left-28 top-24 rotate-[3deg]" },
  { icon: ShieldCheck, label: "Security", className: "left-4 top-48 rotate-[2deg]" },
  { icon: FileCheck2, label: "Compliance", className: "left-32 top-64 rotate-[-3deg]" },
  { icon: AlertTriangle, label: "Risk", className: "left-8 top-[21rem] rotate-[4deg]" },
];

interface MetricCard {
  label: string;
  value: string;
  trend: string;
  tone: "success" | "warning" | "critical" | "info";
}

const METRIC_CARDS: MetricCard[] = [
  { label: "Security Posture", value: "94%", trend: "+2.1%", tone: "success" },
  { label: "Cloud Resources", value: "1,284", trend: "+38", tone: "info" },
  { label: "Compliance", value: "87%", trend: "+0.6%", tone: "success" },
  { label: "Critical Risks", value: "3", trend: "-2", tone: "critical" },
];

export function LoginMarketingPanel() {
  return (
    <div
      className={cn(
        "relative hidden h-full flex-col justify-between overflow-hidden p-10 xl:flex xl:p-14",
        "bg-gradient-to-br from-background via-background to-cyan-soft",
      )}
    >
      {/* Restrained dot-grid texture — a blueprint feel without any
          neon/glassmorphism excess. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.4]"
        style={{
          backgroundImage: "radial-gradient(var(--color-border) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
        }}
      />

      <div className="relative flex items-center gap-2.5">
        <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-white">
          <ShieldCheck className="size-5" aria-hidden="true" />
        </div>
        <div className="flex flex-col leading-tight">
          <span className="text-card-title text-text">ComplianceIQ</span>
          <span className="text-caption">Cloud Security &amp; Compliance Intelligence</span>
        </div>
      </div>

      <div className="relative grid flex-1 grid-cols-2 items-center gap-8 py-10">
        <div className="flex flex-col gap-4">
          <h1 className="text-display text-text">
            Secure your cloud.
            <br />
            Prove your compliance.
          </h1>
          <p className="text-body-secondary max-w-sm">
            Unified cloud security posture, risk intelligence and compliance
            visibility.
          </p>
        </div>

        {/* Abstract, decorative "layered dashboard" collage — see
            module docstring: labels only, no live data. */}
        <div aria-hidden="true" className="relative hidden h-[26rem] xl:block">
          {FLOATING_CARDS.map(({ icon: Icon, label, className }) => (
            <div
              key={label}
              className={cn(
                "motion-safe:animate-[float_6s_ease-in-out_infinite] absolute flex items-center gap-2 rounded-lg border border-border bg-surface px-3.5 py-2.5 shadow-md",
                className,
              )}
            >
              <div className="flex size-7 items-center justify-center rounded-md bg-cyan-soft text-cyan">
                <Icon className="size-4" />
              </div>
              <span className="text-label text-text">{label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="relative grid grid-cols-2 gap-3 xl:grid-cols-4">
        {METRIC_CARDS.map((metric) => (
          <div
            key={metric.label}
            className="flex flex-col gap-1.5 rounded-lg border border-border bg-surface p-3.5 shadow-sm"
          >
            <span className="text-caption">{metric.label}</span>
            <span className="text-section-title text-text">{metric.value}</span>
            <Badge tone={metric.tone} className="w-fit">
              {metric.trend}
            </Badge>
          </div>
        ))}
      </div>
    </div>
  );
}
