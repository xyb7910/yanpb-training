/**
 * Presentation helpers shared by the platform admin pages.
 * Chinese labels come from `@yanpb/shared-types` where they exist.
 */
import type { AuditLog, Json } from "@yanpb/database-types";
import { PLATFORM_ROLE_LABELS, type PlatformRoleName } from "@yanpb/shared-types";

export const ORGANIZATION_STATUS_LABELS: Record<"active" | "suspended", string> = {
  active: "正常",
  suspended: "已停用",
};

export const ORGANIZATION_STATUS_VARIANTS: Record<"active" | "suspended", "success" | "destructive"> = {
  active: "success",
  suspended: "destructive",
};

export function formatPlatformRoles(roles: readonly string[]): string {
  if (roles.length === 0) return "—";
  return roles.map((role) => PLATFORM_ROLE_LABELS[role as PlatformRoleName] ?? role).join(" / ");
}

export function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1)}…`;
}

function serializeSummary(value: Json | null): string | null {
  if (value === null) return null;
  const serialized = JSON.stringify(value);
  return serialized ?? String(value);
}

/** Human-readable, truncated diff summary for one audit log row. */
export function formatAuditSummary(log: AuditLog): string {
  const before = serializeSummary(log.before_summary);
  const after = serializeSummary(log.after_summary);
  if (before && after && before !== after) return truncate(`${before} → ${after}`, 180);
  return truncate(after ?? before ?? "—", 180);
}

/** Deterministic short label for a UUID (full value stays available via title/tooltip). */
export function shortId(value: string | null | undefined): string {
  if (!value) return "—";
  return value.slice(0, 8);
}
