import type { ScanResource } from "@/lib/api/scans";

/** Provider labels. `provider` is a free string on the wire; only `aws`
 * and `azure` are implemented (GCP is a documented 422), so anything
 * else is shown as-is rather than mapped to a guess. */
const PROVIDER_LABELS: Record<string, string> = { aws: "AWS", azure: "Azure" };

export function providerLabel(provider: string): string {
  return PROVIDER_LABELS[provider] ?? provider.toUpperCase();
}

/**
 * A scan's scope as one line: `AWS · 1111…` / `AWS · us-east-1`.
 *
 * Built only from `provider`, `account_id`, `directory_id` and
 * `regions` — the four fields the API actually returns. There is no
 * environment name ("Production", "Staging") anywhere in the scan
 * contract, so none is shown; the reference design's environment labels
 * have no backend source.
 */
export function describeScope(scan: ScanResource): string {
  const parts = [providerLabel(scan.provider)];
  const target = scan.account_id ?? scan.directory_id;
  if (target) parts.push(target);
  else if (scan.regions.length > 0) parts.push(scan.regions.join(", "));
  return parts.join(" · ");
}

/** Regions as a display string, or null when the scan named none
 * (an all-regions scan is represented by an empty list). */
export function describeRegions(scan: ScanResource): string | null {
  return scan.regions.length > 0 ? scan.regions.join(", ") : null;
}
