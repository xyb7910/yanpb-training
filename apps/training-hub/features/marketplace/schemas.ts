import { z } from "zod";

/**
 * `training.list_marketplace` RPC 返回的 JSON 结构（{ items, total }）。
 * 数据库返回值是不可信边界，用 Zod 收窄后再渲染，避免把 `any` 带进页面。
 *
 * 迁移 0106 实际返回字段：publication_id / training_set_id / version_id / slug / title /
 * summary / category / license / updated_at / author_display_name。
 * 这里同时兼容版本号、题数等可选字段，缺失时由页面按真实数据补齐或省略。
 */
export const marketplaceListItemSchema = z.object({
  slug: z.string().min(1),
  title: z.string().min(1),
  publication_id: z.string().nullish(),
  training_set_id: z.string().nullish(),
  version_id: z.string().nullish(),
  summary: z.string().nullish(),
  category: z.string().nullish(),
  license: z.string().nullish(),
  author_display_name: z.string().nullish(),
  author_name: z.string().nullish(),
  version_no: z.coerce.number().nullish(),
  item_count: z.coerce.number().nullish(),
  updated_at: z.string().nullish(),
  published_at: z.string().nullish(),
});

export type MarketplaceListItem = z.infer<typeof marketplaceListItemSchema>;

/** 市场列表卡片渲染所需的规范化字段（全部来自数据库，不伪造）。 */
export type MarketplaceCardItem = {
  slug: string;
  title: string;
  summary: string | null;
  category: string | null;
  license: string | null;
  authorName: string | null;
  versionNo: number | null;
  itemCount: number | null;
  updatedAt: string | null;
  publishedAt: string | null;
};

export const marketplaceListEnvelopeSchema = z.object({
  items: z.array(z.unknown()).default([]),
  total: z.coerce.number().int().min(0).default(0),
});

/** 市场作者展示名补充查询：用 list_marketplace RPC 按标题找到同一 slug 的记录。 */
export const marketplaceAuthorItemSchema = z.object({
  slug: z.string(),
  author_display_name: z.string().nullish(),
});

/** 分页查询参数（searchParams 解析失败时回落到第 1 页、无筛选）。 */
export const marketplaceQuerySchema = z.object({
  q: z.string().trim().max(120).optional().catch(undefined),
  category: z.string().trim().max(40).optional().catch(undefined),
  page: z.coerce.number().int().min(1).catch(1),
});

export type MarketplaceQuery = z.infer<typeof marketplaceQuerySchema>;
