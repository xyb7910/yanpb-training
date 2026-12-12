import { problemFilterSchema } from "@yanpb/shared-validation";

/**
 * Pure URL/filter helpers shared by server queries and client filter controls.
 * This module must stay free of server-only imports so it can be bundled client-side.
 */

/** Parsed filter shape produced by `problemFilterSchema`. */
export type ProblemFilters = ReturnType<typeof problemFilterSchema.parse>;

export const EMPTY_FILTERS: ProblemFilters = { page: 1 };

/** Removes characters that would break a PostgREST `or()` filter expression. */
export function sanitizeSearchTerm(term: string): string {
  return term
    .trim()
    .replace(/[%,()*_\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

/** Parses the `searchParams` of `/coach/problems` into typed filters. */
export function parseProblemFilters(
  raw: Record<string, string | string[] | undefined>,
): ProblemFilters {
  const parsed = problemFilterSchema.safeParse({
    q: raw.q,
    platform: raw.platform,
    difficulty: raw.difficulty,
    tag: raw.tag,
    page: raw.page,
  });
  return parsed.success ? parsed.data : EMPTY_FILTERS;
}

export function buildProblemsHref(filters: ProblemFilters, page = filters.page): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.platform) params.set("platform", filters.platform);
  if (filters.difficulty) params.set("difficulty", String(filters.difficulty));
  if (filters.tag) params.set("tag", filters.tag);
  params.set("page", String(page));
  return `/coach/problems?${params.toString()}`;
}
