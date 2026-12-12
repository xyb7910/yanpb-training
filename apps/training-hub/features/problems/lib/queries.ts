import type { OjPlatform, Problem, Tag } from "@yanpb/database-types";
import { PAGE_SIZE } from "@yanpb/shared-types";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createServerClient } from "@/lib/supabase/server";
import { sanitizeSearchTerm, type ProblemFilters } from "./filters";
import type { TrainingClient } from "./training-client";

export type { ProblemFilters } from "./filters";
export {
  buildProblemsHref,
  EMPTY_FILTERS,
  parseProblemFilters,
  sanitizeSearchTerm,
} from "./filters";

export type ProblemWithMeta = {
  problem: Problem;
  platform: OjPlatform | null;
  tags: Tag[];
};

export type ProblemsPageData = {
  filters: ProblemFilters;
  rows: ProblemWithMeta[];
  total: number;
  page: number;
  totalPages: number;
  platforms: OjPlatform[];
  tagOptions: Tag[];
};

export type ProblemsPageResult =
  { ok: true; data: ProblemsPageData } | { ok: false; message: string };

async function loadPlatforms(
  training: TrainingClient,
): Promise<{ ok: true; platforms: OjPlatform[] } | { ok: false; message: string }> {
  const { data, error } = await training.from("oj_platforms").select("*").order("key");
  if (error) {
    logServerError("problems.loadPlatforms", error);
    return { ok: false, message: toUserMessage(error) };
  }
  return { ok: true, platforms: data ?? [] };
}

/** OJ registry for manual entry forms. */
export async function loadOjPlatforms(): Promise<
  { ok: true; platforms: OjPlatform[] } | { ok: false; message: string }
> {
  const supabase = await createServerClient();
  return loadPlatforms(supabase.schema("training"));
}

async function attachMeta(training: TrainingClient, rows: Problem[]): Promise<ProblemWithMeta[]> {
  if (rows.length === 0) return [];

  const platformIds = [...new Set(rows.map((row) => row.platform_id))];
  const { data: platforms } = await training.from("oj_platforms").select("*").in("id", platformIds);
  const platformMap = new Map((platforms ?? []).map((platform) => [platform.id, platform]));

  const problemIds = rows.map((row) => row.id);
  const { data: links } = await training
    .from("problem_tags")
    .select("*")
    .in("problem_id", problemIds);
  const tagIds = [...new Set((links ?? []).map((link) => link.tag_id))];
  const { data: tags } = tagIds.length
    ? await training.from("tags").select("*").in("id", tagIds)
    : { data: [] as Tag[] };
  const tagMap = new Map((tags ?? []).map((tag) => [tag.id, tag]));

  const tagsByProblem = new Map<string, Tag[]>();
  for (const link of links ?? []) {
    const tag = tagMap.get(link.tag_id);
    if (!tag) continue;
    const bucket = tagsByProblem.get(link.problem_id) ?? [];
    bucket.push(tag);
    tagsByProblem.set(link.problem_id, bucket);
  }

  return rows.map((problem) => ({
    problem,
    platform: platformMap.get(problem.platform_id) ?? null,
    tags: (tagsByProblem.get(problem.id) ?? []).sort((a, b) =>
      a.name.localeCompare(b.name, "zh-CN"),
    ),
  }));
}

/** Unified problem-bank listing with search, platform / difficulty / tag filters and pagination. */
export async function loadProblemsPage(filters: ProblemFilters): Promise<ProblemsPageResult> {
  const supabase = await createServerClient();
  const training = supabase.schema("training");

  const platformsResult = await loadPlatforms(training);
  if (!platformsResult.ok) return platformsResult;
  const platforms = platformsResult.platforms;

  const { data: tagRows, error: tagError } = await training
    .from("tags")
    .select("*")
    .order("kind")
    .order("name")
    .limit(300);
  if (tagError) {
    logServerError("problems.loadProblemsPage.tags", tagError);
    return { ok: false, message: toUserMessage(tagError) };
  }
  const tagOptions = tagRows ?? [];

  const emptyData = (page: number): ProblemsPageData => ({
    filters,
    rows: [],
    total: 0,
    page,
    totalPages: 1,
    platforms,
    tagOptions,
  });

  // Tag filter: resolve slug -> problem ids first (no nested selects in this schema).
  let problemIdFilter: string[] | null = null;
  if (filters.tag) {
    const { data: tagRow } = await training
      .from("tags")
      .select("id")
      .eq("slug", filters.tag)
      .limit(1)
      .maybeSingle();
    if (!tagRow) return { ok: true, data: emptyData(1) };
    const { data: links, error: linkError } = await training
      .from("problem_tags")
      .select("problem_id")
      .eq("tag_id", tagRow.id)
      .limit(500);
    if (linkError) {
      logServerError("problems.loadProblemsPage.problemTags", linkError);
      return { ok: false, message: toUserMessage(linkError) };
    }
    problemIdFilter = (links ?? []).map((link) => link.problem_id);
    if (problemIdFilter.length === 0) return { ok: true, data: emptyData(1) };
  }

  let query = training.from("problems").select("*", { count: "exact" });

  if (filters.platform) {
    const platform = platforms.find((candidate) => candidate.key === filters.platform);
    if (!platform) return { ok: true, data: emptyData(1) };
    query = query.eq("platform_id", platform.id);
  }
  if (filters.difficulty) query = query.eq("difficulty_internal", filters.difficulty);
  if (problemIdFilter) query = query.in("id", problemIdFilter);
  if (filters.q) {
    const term = sanitizeSearchTerm(filters.q);
    if (term) query = query.or(`title.ilike.%${term}%,external_id.ilike.%${term}%`);
  }

  const from = (filters.page - 1) * PAGE_SIZE;
  const { data, count, error } = await query
    .order("updated_at", { ascending: false })
    .order("external_id", { ascending: true })
    .range(from, from + PAGE_SIZE - 1);

  if (error) {
    logServerError("problems.loadProblemsPage", error);
    return { ok: false, message: toUserMessage(error) };
  }

  const rows = await attachMeta(training, data ?? []);
  const total = count ?? rows.length;

  return {
    ok: true,
    data: {
      filters,
      rows,
      total,
      page: filters.page,
      totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      platforms,
      tagOptions,
    },
  };
}

/** Left-hand problem search inside the training-set editor (no pagination needed). */
export async function searchProblemsForEditor(
  query: string,
  limit = 10,
): Promise<ProblemWithMeta[]> {
  const supabase = await createServerClient();
  const training = supabase.schema("training");

  let request = training.from("problems").select("*");
  const term = sanitizeSearchTerm(query);
  if (term) request = request.or(`title.ilike.%${term}%,external_id.ilike.%${term}%`);

  const { data, error } = await request.order("updated_at", { ascending: false }).limit(limit);
  if (error) {
    logServerError("problems.searchProblemsForEditor", error);
    return [];
  }
  return attachMeta(training, data ?? []);
}

/** Loads problems by ids (used by the editor and other coach screens). */
export async function loadProblemsByIds(
  ids: readonly string[],
): Promise<Map<string, ProblemWithMeta>> {
  if (ids.length === 0) return new Map();
  const supabase = await createServerClient();
  const training = supabase.schema("training");
  const { data, error } = await training
    .from("problems")
    .select("*")
    .in("id", [...ids]);
  if (error) {
    logServerError("problems.loadProblemsByIds", error);
    return new Map();
  }
  const enriched = await attachMeta(training, data ?? []);
  return new Map(enriched.map((row) => [row.problem.id, row]));
}
