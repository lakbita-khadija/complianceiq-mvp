import { Cloud } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle, DonutChart } from "@/components/ui";

/**
 * No live fetch here, deliberately: `GET /api/v1/scans` — the only path
 * to a real resource inventory (`GET /scans/{key}/resources`) — is
 * wired to `503 service_unavailable` in BOTH of Core's current
 * composition profiles (`build_production_app` AND `build_stub_app`;
 * see `_UnavailableScanSubmission` in `composition.py`). There is no
 * "Cloud Coverage" or aggregate resource-count endpoint at all. Writing
 * a fetch here would only ever produce a 503 against the current
 * backend — the shell is preserved (§5.C) with an honest explanation
 * instead of a network call that cannot succeed.
 */
export function CloudEnvironmentCard() {
  return (
    <Card className="flex flex-col">
      <CardHeader>
        <CardTitle>Cloud Environment</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <DonutChart segments={[]} size={140} strokeWidth={16}>
          <Cloud className="size-6 text-muted" aria-hidden="true" />
        </DonutChart>
        <div className="flex flex-col gap-1">
          <p className="text-card-title text-text">Resource inventory not available</p>
          <p className="text-body-secondary max-w-xs">
            Scan listing isn't configured on this deployment yet, so cloud resource counts can't be shown.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
