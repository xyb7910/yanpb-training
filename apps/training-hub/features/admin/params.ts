/**
 * Search-param parsing helpers for the platform admin routes.
 *
 * All values come from the URL, so every helper is defensive: invalid input
 * degrades to a safe default instead of throwing. Database filters are built
 * from the sanitized values only (never from raw input), which keeps the
 * PostgREST filter syntax intact.
 */
import { PUBLICATION_STATUSES, type PublicationStatusName } from "@yanpb/shared-types";

export type SearchParamValue = string | string[] | undefined;
export type SearchParamsRecord = Record<string, SearchParamValue>;

/** First string value of a search param (arrays are collapsed to their first item). */
export function firstParam(params: SearchParamsRecord, key: string): string {
  const value = params[key];
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

/** Trimmed, length-capped string param. */
export function readSearch(params: SearchParamsRecord, key: string, maxLength = 120): string {
  return firstParam(params, key).trim().slice(0, maxLength);
}

/** 1-based page number, clamped to a sane range. */
export function readPage(params: SearchParamsRecord): number {
  const raw = Number.parseInt(firstParam(params, "page"), 10);
  if (!Number.isFinite(raw) || raw < 1) return 1;
  return Math.min(raw, 10000);
}

/**
 * Removes characters that have meaning inside a PostgREST filter expression
 * (`,` separates filters, `()` group them, `%`/`*` are LIKE wildcards).
 * The result is only used as the ILIKE pattern, never concatenated into SQL.
 */
export function sanitizeLike(value: string): string {
  return value
    .replace(/[%,()*\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

export type OrganizationStatusFilter = "all" | "active" | "suspended";

export function readOrganizationStatusFilter(params: SearchParamsRecord): OrganizationStatusFilter {
  const raw = readSearch(params, "status", 20);
  if (raw === "active" || raw === "suspended" || raw === "all") return raw;
  return "all";
}

export type PublicationStatusFilter = "all" | PublicationStatusName;

export function readPublicationStatusFilter(params: SearchParamsRecord): PublicationStatusFilter {
  const raw = readSearch(params, "status", 40);
  if (raw === "all") return "all";
  if ((PUBLICATION_STATUSES as readonly string[]).includes(raw)) return raw as PublicationStatusName;
  // The review queue is the default entry point of the marketplace page.
  return "pending_review";
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function readUuidParam(params: SearchParamsRecord, key: string): string | null {
  const raw = firstParam(params, key).trim();
  return isUuid(raw) ? raw.toLowerCase() : null;
}

/** `YYYY-MM-DD` calendar day in Asia/Shanghai, or null when invalid. */
export function readDateParam(params: SearchParamsRecord, key: string): string | null {
  const raw = readSearch(params, key, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  return Number.isNaN(new Date(`${raw}T00:00:00+08:00`).getTime()) ? null : raw;
}

/** Asia/Shanghai has no daylight saving time, so a fixed UTC+08:00 offset is exact. */
const SHANGHAI_OFFSET = "+08:00";

export function shanghaiDayStartIso(date: string): string {
  return new Date(`${date}T00:00:00${SHANGHAI_OFFSET}`).toISOString();
}

export function shanghaiDayEndIso(date: string): string {
  return new Date(`${date}T23:59:59.999${SHANGHAI_OFFSET}`).toISOString();
}

/** `2026-07` + Asia/Shanghai => `[start, end)` ISO instants. */
export function monthRangeIso(monthKey: string): { start: string; end: string } {
  const [yearPart, monthPart] = monthKey.split("-");
  const year = Number.parseInt(yearPart ?? "", 10);
  const month = Number.parseInt(monthPart ?? "", 10);
  const start = new Date(`${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01T00:00:00${SHANGHAI_OFFSET}`);
  const next = new Date(Date.UTC(year, month, 1));
  const nextKey = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
  return {
    start: start.toISOString(),
    end: new Date(`${nextKey}-01T00:00:00${SHANGHAI_OFFSET}`).toISOString(),
  };
}

export type MonthBucket = { key: string; label: string };

function shanghaiYearMonth(date: Date): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const year = Number.parseInt(parts.find((part) => part.type === "year")?.value ?? "", 10);
  const month = Number.parseInt(parts.find((part) => part.type === "month")?.value ?? "", 10);
  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    return { year: new Date().getUTCFullYear(), month: new Date().getUTCMonth() + 1 };
  }
  return { year, month };
}

/** The last `count` calendar months in Asia/Shanghai, oldest first. */
export function lastMonthBuckets(count: number): MonthBucket[] {
  const { year, month } = shanghaiYearMonth(new Date());
  const buckets: MonthBucket[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const cursor = new Date(Date.UTC(year, month - 1 - offset, 1));
    const cursorYear = cursor.getUTCFullYear();
    const cursorMonth = cursor.getUTCMonth() + 1;
    buckets.push({
      key: `${cursorYear}-${String(cursorMonth).padStart(2, "0")}`,
      label: `${cursorYear}年${cursorMonth}月`,
    });
  }
  return buckets;
}

/** Month key (`YYYY-MM`, Asia/Shanghai) of a timestamp, or null when invalid. */
export function monthKeyOf(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const { year, month } = shanghaiYearMonth(date);
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** Builds a URL preserving only defined, non-empty query params. */
export function buildHref(basePath: string, params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}
