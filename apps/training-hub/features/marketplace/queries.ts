import { canAuthorContent } from "@yanpb/auth-helpers";
import type {
  OjPlatform,
  Problem,
  TrainingSetItem,
  TrainingSetPublication,
  TrainingSetSection,
  TrainingSetVersion,
} from "@yanpb/database-types";
import { getMyMemberships, getSession, type MembershipSummary } from "@/lib/auth/session";
import { toUserMessage } from "@/lib/errors";
import { createServerClient, type SupabaseServerClient } from "@/lib/supabase/server";
import { MARKETPLACE_PAGE_SIZE, platformLabel } from "@/features/marketplace/constants";
import {
  marketplaceAuthorItemSchema,
  marketplaceListEnvelopeSchema,
  marketplaceListItemSchema,
  type MarketplaceCardItem,
  type MarketplaceListItem,
  type MarketplaceQuery,
} from "@/features/marketplace/schemas";

/* ---------------------------------- 列表 ---------------------------------- */

export type MarketplaceListResult =
  | { ok: true; items: MarketplaceCardItem[]; total: number; page: number; pageCount: number }
  | { ok: false; message: string };

function normalizedAuthor(item: { author_display_name?: string | null; author_name?: string | null }): string | null {
  const name = item.author_display_name ?? item.author_name ?? null;
  const trimmed = name?.trim();
  return trimmed ? trimmed : null;
}

/**
 * 调用 training.list_marketplace RPC（只返回 approved 发布版本）。
 * RPC 只返回公开字段；版本号 / 题数 / 发布时间用本页条目的 version_id 再做一次真实查询补齐，
 * 保证卡片不显示估算或伪造数字。
 */
export async function listMarketplace(query: MarketplaceQuery): Promise<MarketplaceListResult> {
  let supabase: SupabaseServerClient;
  try {
    supabase = await createServerClient();
  } catch (error) {
    return { ok: false, message: toUserMessage(error) };
  }
  const training = supabase.schema("training");

  const offset = (query.page - 1) * MARKETPLACE_PAGE_SIZE;
  const { data, error } = await training.rpc("list_marketplace", {
    p_query: query.q ?? null,
    p_category: query.category ?? null,
    p_limit: MARKETPLACE_PAGE_SIZE,
    p_offset: offset,
  });

  if (error) return { ok: false, message: toUserMessage(error) };

  const envelope = marketplaceListEnvelopeSchema.safeParse(data ?? null);
  if (!envelope.success) {
    return { ok: false, message: "市场数据格式异常，请稍后重试或联系平台管理员。" };
  }

  const parsedItems: MarketplaceListItem[] = [];
  for (const raw of envelope.data.items) {
    const parsed = marketplaceListItemSchema.safeParse(raw);
    if (parsed.success) parsedItems.push(parsed.data);
  }

  const versionIds = [...new Set(parsedItems.map((item) => item.version_id).filter((id): id is string => Boolean(id)))];

  const versionNoById = new Map<string, { versionNo: number | null; publishedAt: string | null }>();
  const itemCountByVersion = new Map<string, number>();

  if (versionIds.length > 0) {
    const { data: versionRows } = await training
      .from("training_set_versions")
      .select("id, version_no, published_at")
      .in("id", versionIds);
    for (const row of versionRows ?? []) {
      versionNoById.set(row.id, { versionNo: row.version_no, publishedAt: row.published_at });
    }

    const { data: itemRows } = await training
      .from("training_set_items")
      .select("id, version_id")
      .in("version_id", versionIds);
    for (const row of itemRows ?? []) {
      itemCountByVersion.set(row.version_id, (itemCountByVersion.get(row.version_id) ?? 0) + 1);
    }
  }

  const items: MarketplaceCardItem[] = parsedItems.map((item) => {
    const versionMeta = item.version_id ? versionNoById.get(item.version_id) : undefined;
    return {
      slug: item.slug,
      title: item.title,
      summary: item.summary ?? null,
      category: item.category ?? null,
      license: item.license ?? null,
      authorName: normalizedAuthor(item),
      versionNo: item.version_no ?? versionMeta?.versionNo ?? null,
      itemCount: item.item_count ?? (item.version_id ? (itemCountByVersion.get(item.version_id) ?? 0) : null),
      updatedAt: item.updated_at ?? null,
      publishedAt: item.published_at ?? versionMeta?.publishedAt ?? null,
    };
  });

  const total = envelope.data.total;
  return {
    ok: true,
    items,
    total,
    page: query.page,
    pageCount: Math.max(1, Math.ceil(total / MARKETPLACE_PAGE_SIZE)),
  };
}

/* ---------------------------------- 详情 ---------------------------------- */

export type PublicPublication = Pick<
  TrainingSetPublication,
  | "id"
  | "training_set_id"
  | "version_id"
  | "slug"
  | "title"
  | "summary"
  | "category"
  | "license"
  | "status"
  | "reviewed_at"
  | "created_at"
  | "updated_at"
>;

export type PublicVersion = Pick<
  TrainingSetVersion,
  "id" | "training_set_id" | "version_no" | "status" | "title_snapshot" | "description_snapshot" | "created_by" | "created_at" | "published_at" | "note"
>;

export type PublicSection = Pick<TrainingSetSection, "id" | "title" | "sort_order">;

export type PublicItem = Pick<TrainingSetItem, "id" | "section_id" | "problem_id" | "item_type" | "sort_order">;

export type PublicProblem = Pick<
  Problem,
  "id" | "external_id" | "title" | "url" | "difficulty_original" | "difficulty_internal" | "competition_tags" | "summary"
> & { platformLabel: string };

/** 匿名访问 problems 只有列级权限（不含 created_by 等内部字段），因此按列显式读取。 */
type ProblemFields = Pick<
  Problem,
  "id" | "platform_id" | "external_id" | "title" | "url" | "difficulty_original" | "difficulty_internal" | "competition_tags" | "summary"
>;

export type MarketplaceProblem = { item: PublicItem; problem: PublicProblem | null };

export type MarketplaceSection = { section: PublicSection; items: MarketplaceProblem[] };

export type MarketplaceDetail = {
  publication: PublicPublication;
  version: PublicVersion;
  authorName: string | null;
  sections: MarketplaceSection[];
  ungrouped: MarketplaceProblem[];
  problemCount: number;
};

export type MarketplaceDetailResult =
  | { ok: true; data: MarketplaceDetail }
  | { ok: false; kind: "not_found" | "error"; message: string };

const UNGROUPED_KEY = "__ungrouped__";

function errorResult(error: unknown): MarketplaceDetailResult {
  return { ok: false, kind: "error", message: toUserMessage(error) };
}

function toPublicProblem(problem: ProblemFields, platform: OjPlatform | undefined): PublicProblem {
  return {
    id: problem.id,
    external_id: problem.external_id,
    title: problem.title,
    url: problem.url,
    difficulty_original: problem.difficulty_original,
    difficulty_internal: problem.difficulty_internal,
    competition_tags: problem.competition_tags,
    summary: problem.summary,
    platformLabel: platformLabel(platform?.key, platform?.name),
  };
}

/**
 * 公开题单详情。严格分步查询（不嵌套 select）：
 * publication(approved) → version → sections → items → problems → oj_platforms → 作者展示名。
 * 只读取公开字段；机构、成员、学生等内部数据不在查询范围内。
 */
export async function getMarketplaceDetail(slug: string): Promise<MarketplaceDetailResult> {
  let supabase: SupabaseServerClient;
  try {
    supabase = await createServerClient();
  } catch (error) {
    return errorResult(error);
  }
  const training = supabase.schema("training");

  const { data: publicationRow, error: publicationError } = await training
    .from("training_set_publications")
    .select("*")
    .eq("slug", slug)
    .eq("status", "approved")
    .maybeSingle();

  if (publicationError) return errorResult(publicationError);
  if (!publicationRow) {
    return { ok: false, kind: "not_found", message: "该公开题单不存在、未通过审核或已下架。" };
  }

  const { data: versionRow, error: versionError } = await training
    .from("training_set_versions")
    .select("*")
    .eq("id", publicationRow.version_id)
    .maybeSingle();

  if (versionError) return errorResult(versionError);
  if (!versionRow) {
    return { ok: false, kind: "not_found", message: "该题单的公开版本已不存在，可能已被归档。" };
  }

  const { data: sectionRows, error: sectionError } = await training
    .from("training_set_sections")
    .select("*")
    .eq("version_id", publicationRow.version_id)
    .order("sort_order", { ascending: true });

  if (sectionError) return errorResult(sectionError);

  const { data: itemRows, error: itemError } = await training
    .from("training_set_items")
    .select("*")
    .eq("version_id", publicationRow.version_id)
    .order("sort_order", { ascending: true });

  if (itemError) return errorResult(itemError);

  const items = itemRows ?? [];
  const problemIds = [...new Set(items.map((item) => item.problem_id))];

  let problemRows: ProblemFields[] = [];
  if (problemIds.length > 0) {
    const { data, error } = await training
      .from("problems")
      .select("id, platform_id, external_id, title, url, difficulty_original, difficulty_internal, competition_tags, summary")
      .in("id", problemIds);
    if (error) return errorResult(error);
    problemRows = data ?? [];
  }

  const platformIds = [...new Set(problemRows.map((problem) => problem.platform_id))];
  let platformRows: OjPlatform[] = [];
  if (platformIds.length > 0) {
    const { data } = await training.from("oj_platforms").select("*").in("id", platformIds);
    platformRows = data ?? [];
  }

  // 作者展示名：公开市场只暴露展示名。training.list_marketplace 为 SECURITY DEFINER RPC，
  // 内部读取 public.profiles.display_name，因此匿名用户也能看到已上架题单的作者展示名；
  // 直接查 profiles 会被 RLS 拒绝（profiles 仅本人可读），所以这里复用市场 RPC。
  let authorName: string | null = null;
  const { data: marketData } = await training.rpc("list_marketplace", {
    p_query: publicationRow.title,
    p_category: null,
    p_limit: 100,
    p_offset: 0,
  });
  const marketEnvelope = marketplaceListEnvelopeSchema.safeParse(marketData ?? null);
  if (marketEnvelope.success) {
    for (const raw of marketEnvelope.data.items) {
      const item = marketplaceAuthorItemSchema.safeParse(raw);
      if (item.success && item.data.slug === slug) {
        authorName = normalizedAuthor(item.data);
        break;
      }
    }
  }

  const problemById = new Map(problemRows.map((problem) => [problem.id, problem]));
  const platformById = new Map(platformRows.map((platform) => [platform.id, platform]));

  const grouped = new Map<string, MarketplaceProblem[]>();
  for (const item of items) {
    const problem = problemById.get(item.problem_id);
    const mapped: MarketplaceProblem = {
      item: {
        id: item.id,
        section_id: item.section_id,
        problem_id: item.problem_id,
        item_type: item.item_type,
        sort_order: item.sort_order,
      },
      problem: problem ? toPublicProblem(problem, platformById.get(problem.platform_id)) : null,
    };
    const key = item.section_id ?? UNGROUPED_KEY;
    const bucket = grouped.get(key);
    if (bucket) bucket.push(mapped);
    else grouped.set(key, [mapped]);
  }

  const publication: PublicPublication = {
    id: publicationRow.id,
    training_set_id: publicationRow.training_set_id,
    version_id: publicationRow.version_id,
    slug: publicationRow.slug,
    title: publicationRow.title,
    summary: publicationRow.summary,
    category: publicationRow.category,
    license: publicationRow.license,
    status: publicationRow.status,
    reviewed_at: publicationRow.reviewed_at,
    created_at: publicationRow.created_at,
    updated_at: publicationRow.updated_at,
  };

  const version: PublicVersion = {
    id: versionRow.id,
    training_set_id: versionRow.training_set_id,
    version_no: versionRow.version_no,
    status: versionRow.status,
    title_snapshot: versionRow.title_snapshot,
    description_snapshot: versionRow.description_snapshot,
    created_by: versionRow.created_by,
    created_at: versionRow.created_at,
    published_at: versionRow.published_at,
    note: versionRow.note,
  };

  const sections: MarketplaceSection[] = (sectionRows ?? []).map((section) => ({
    section: { id: section.id, title: section.title, sort_order: section.sort_order },
    items: grouped.get(section.id) ?? [],
  }));

  return {
    ok: true,
    data: {
      publication,
      version,
      authorName,
      sections,
      ungrouped: grouped.get(UNGROUPED_KEY) ?? [],
      problemCount: items.length,
    },
  };
}

/* ------------------------------- 当前访问者 ------------------------------- */

export type MarketplaceViewer = {
  signedIn: boolean;
  isFavorite: boolean;
  memberships: MembershipSummary[];
  /** 只有机构教练 / 管理员可以复制公开题单到本机构。 */
  canCopy: boolean;
};

/** 详情页的登录状态、收藏状态与可复制机构信息（未登录时全部为 false/空）。 */
export async function getMarketplaceViewer(trainingSetId: string): Promise<MarketplaceViewer> {
  const session = await getSession();
  if (!session) {
    return { signedIn: false, isFavorite: false, memberships: [], canCopy: false };
  }

  let isFavorite = false;
  try {
    const training = (await createServerClient()).schema("training");
    const { data } = await training
      .from("training_set_favorites")
      .select("user_id, training_set_id")
      .eq("user_id", session.user.id)
      .eq("training_set_id", trainingSetId)
      .maybeSingle();
    isFavorite = Boolean(data);
  } catch {
    isFavorite = false;
  }

  const memberships = await getMyMemberships();
  return {
    signedIn: true,
    isFavorite,
    memberships,
    canCopy: memberships.some((membership) => canAuthorContent(membership.role)),
  };
}
