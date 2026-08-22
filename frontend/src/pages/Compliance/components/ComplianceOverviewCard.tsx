import { Card, Skeleton } from "@/components/ui";
import type { ComplianceScoreResource } from "@/lib/api/scores";
import type { AggregatedControl } from "@/lib/compliance/controls";
import { formatWhen } from "@/lib/utils/humanize";

/**
 * The compact overview.
 *
 * Every row is a real value or an explicit dash:
 *  - Framework, from the selected score's `scope_value`
 *  - Controls observed / Compliant / Attention required, counted from
 *    the aggregate (and labelled "observed", because controls with no
 *    findings cannot be enumerated)
 *  - Last assessment, from the score's real `computed_at`
 *
 * The reference's "Controls evaluated 82" is a framework-wide
 * denominator that no endpoint provides, so the equivalent row states
 * what it actually is: how many controls appear in the findings.
 */
export function ComplianceOverviewCard({
  score,
  controls,
  loading,
}: {
  score: ComplianceScoreResource | null;
  controls: AggregatedControl[] | null;
  loading: boolean;
}) {
  const compliant = controls?.filter((c) => c.status === "compliant").length ?? null;
  const attention = controls?.filter((c) => c.status !== "compliant").length ?? null;

  const rows: { label: string; value: string }[] = [
    { label: "Current framework", value: score?.scope_value ?? "—" },
    { label: "Controls observed", value: controls ? String(controls.length) : "—" },
    { label: "Compliant", value: compliant === null ? "—" : String(compliant) },
    { label: "Attention required", value: attention === null ? "—" : String(attention) },
    {
      label: "Last assessment",
      value: score?.computed_at ? formatWhen(score.computed_at) : "—",
    },
  ];

  return (
    <Card className="flex flex-col p-5">
      <h2 className="text-card-title text-text">Compliance Overview</h2>
      <dl className="mt-4 flex flex-col gap-2.5">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-4">
            <dt className="text-body-secondary">{row.label}</dt>
            <dd className="min-w-0 truncate text-right text-body font-medium text-text">
              {loading ? <Skeleton className="h-4 w-16" /> : row.value}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
