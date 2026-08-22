/**
 * Reformats a real `rule_id` (e.g. `"s3-bucket-public"`) into readable
 * text (`"S3 bucket public"`). This is NOT inventing a finding title —
 * `FindingResource` has no title field, and this transforms the one
 * real identifier the backend does return rather than writing new
 * descriptive text.
 */
export function humanizeRuleId(ruleId: string): string {
  const words = ruleId.replace(/[-_]+/g, " ").trim();
  if (!words) return ruleId;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Relative time for a single real timestamp (`detected_at`). Falls back
 * to an absolute date past 30 days, where "412d ago" stops being
 * useful to a reader.
 */
export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours < 1) return "Just now";
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return date.toLocaleDateString();
}

/**
 * `duration_seconds` (a real, nullable backend field) as `4m 32s`.
 * Returns null when the backend has no value — the caller renders `—`
 * rather than a fabricated zero.
 */
export function formatDuration(seconds: number | null | undefined): string | null {
  if (seconds === null || seconds === undefined) return null;
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

/** Absolute clock time for a real timestamp, e.g. `08:42`. */
export function formatClock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** `Today · 08:42` / `Aug 19, 21:45` for a real timestamp. */
export function formatWhen(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday = date.toDateString() === yesterday.toDateString();
  const clock = formatClock(iso);
  if (sameDay) return `Today · ${clock}`;
  if (isYesterday) return `Yesterday · ${clock}`;
  return `${date.toLocaleDateString([], { month: "short", day: "numeric" })}, ${clock}`;
}
