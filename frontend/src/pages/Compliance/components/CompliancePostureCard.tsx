import { Info } from "lucide-react";

import { Card, RadialGauge, Skeleton, Tooltip } from "@/components/ui";
import type { ComplianceScoreResource } from "@/lib/api/scores";

function tone(score: number): "success" | "warning" | "critical" {
  if (score >= 85) return "success";
  if (score >= 60) return "warning";
  return "critical";
}

/** The caption tracks the ring: a warning-tone ring above a green
 * "Compliant" caption would read as a better posture than the score. */
const CAPTION_CLASS = {
  success: "text-success",
  warning: "text-warning",
  critical: "text-critical",
} as const;

/**
 * The posture focal point.
 *
 * `score` is a real, server-computed field — the percent of DETERMINATE
 * checks that passed. It is nullable by contract, and `null` means
 * "nothing determinate was evaluated". Per the backend's own schema
 * docstring that must render as no-data, never as 0 or 100, so the ring
 * renders empty and dashed rather than at zero.
 *
 * `coverage` is shown alongside deliberately: a 100% score computed over
 * 4 of 900 checks is an absent posture, not a good one, and coverage is
 * the only field that reveals the difference.
 */
export function CompliancePostureCard({
  score,
  loading,
}: {
  score: ComplianceScoreResource | null;
  loading: boolean;
}) {
  return (
    <Card className="flex flex-col p-5">
      <div className="mb-4 flex items-center gap-1.5">
        <span className="text-card-title text-text">Compliance Posture</span>
        <Tooltip content="Percent of determinate checks that passed">
          <Info className="size-3.5 text-muted" aria-hidden="true" />
        </Tooltip>
      </div>

      <div className="flex flex-1 items-center justify-center">
        {loading ? (
          <Skeleton className="size-[168px] rounded-full" />
        ) : (
          <RadialGauge
            value={score?.score ?? null}
            size={168}
            strokeWidth={16}
            tone={score?.score != null ? tone(score.score) : "primary"}
          >
            {score?.score != null ? (
              <div className="text-center">
                <p className="text-display text-text">{Math.round(score.score)}%</p>
                <p className={`text-caption ${CAPTION_CLASS[tone(score.score)]}`}>Compliant</p>
              </div>
            ) : (
              <div className="px-4 text-center">
                <p className="text-2xl font-bold text-muted" aria-hidden="true">
                  &mdash;
                </p>
                <p className="text-caption">No score computed</p>
              </div>
            )}
          </RadialGauge>
        )}
      </div>

      {!loading && score?.coverage != null && (
        <p className="mt-3 text-center text-caption">
          Coverage: {Math.round(score.coverage)}% of checks could be determined
        </p>
      )}
    </Card>
  );
}
