import type { Metadata } from "next";
import Link from "next/link";
import { Store } from "lucide-react";
import { Alert, Button, EmptyState, Pagination } from "@yanpb/ui";
import { hasSupabaseEnv } from "@/lib/env";
import { MarketplaceCategoryFilter } from "@/features/marketplace/marketplace-category-filter";
import { MarketplaceNotConfigured } from "@/features/marketplace/marketplace-not-configured";
import { MarketplaceSearchForm } from "@/features/marketplace/marketplace-search-form";
import { PublicationCard } from "@/features/marketplace/publication-card";
import { listMarketplace } from "@/features/marketplace/queries";
import { marketplaceQuerySchema } from "@/features/marketplace/schemas";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "题单市场",
  description: "浏览由各机构教练上架、平台审核通过的公开题单版本；复制后成为你机构的独立副本并保留来源与许可。",
};

function buildPageHref(query: { q?: string; category?: string }, page: number): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.category) params.set("category", query.category);
  if (page > 1) params.set("page", String(page));
  const search = params.toString();
  return search ? `/marketplace?${search}` : "/marketplace";
}

export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; page?: string }>;
}) {
  const raw = await searchParams;
  const parsedQuery = marketplaceQuerySchema.safeParse({ q: raw.q, category: raw.category, page: raw.page });
  const query = parsedQuery.success ? parsedQuery.data : { q: undefined, category: undefined, page: 1 };

  if (!hasSupabaseEnv()) return <MarketplaceNotConfigured />;

  const result = await listMarketplace(query);
  const hasFilter = Boolean(query.q || query.category);

  return (
    <>
      <section className="relative border-b border-border">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-grid opacity-40" />
        <div className="page-container relative py-10 sm:py-14">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-medium tracking-wide text-primary">公开题单市场</p>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">由教练上架、平台审核的题单</h1>
            <p className="text-sm text-muted-foreground">
              市场只展示审核通过的题单版本、作者展示名与许可声明，不暴露机构成员等内部信息。
              复制后你会得到一份独立的机构题单，可继续修改与分发。
            </p>
          </div>
          <div className="mt-6 max-w-3xl space-y-3">
            <MarketplaceSearchForm query={query.q} category={query.category} />
            <MarketplaceCategoryFilter query={query.q} activeCategory={query.category} />
          </div>
        </div>
      </section>

      <section className="page-container py-8 sm:py-10">
        {!result.ok ? (
          <div className="space-y-3">
            <Alert variant="error" title="市场数据加载失败">
              {result.message}
            </Alert>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <Link href={buildPageHref(query, query.page)}>重试</Link>
              </Button>
              <Button asChild variant="ghost">
                <Link href="/">返回首页</Link>
              </Button>
            </div>
          </div>
        ) : result.items.length === 0 ? (
          <EmptyState
            icon={<Store className="size-5" />}
            title={hasFilter ? "没有找到匹配的公开题单" : "市场暂时还没有公开题单"}
            description={
              hasFilter
                ? "可以更换关键词或分类后重试；也可以先浏览全部公开题单。"
                : "教练可以在题单编辑器中发起公开上架，经平台审核通过后会显示在这里。"
            }
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {hasFilter ? (
                  <Button asChild variant="outline">
                    <Link href="/marketplace">清除筛选</Link>
                  </Button>
                ) : null}
                <Button asChild>
                  <Link href="/register">免费注册</Link>
                </Button>
              </div>
            }
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">
                共 <span className="font-medium text-foreground">{result.total}</span> 个公开题单 · 第 {result.page} / {result.pageCount} 页
              </p>
              <p className="text-xs text-muted-foreground">按最近更新排序</p>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {result.items.map((item) => (
                <PublicationCard key={item.slug} item={item} />
              ))}
            </div>

            <Pagination
              className="mt-8"
              page={result.page}
              totalPages={result.pageCount}
              hrefFor={(page) => buildPageHref(query, page)}
            />
          </>
        )}
      </section>

      <section className="border-t border-border bg-muted/20">
        <div className="page-container flex flex-col items-start justify-between gap-3 py-8 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <h2 className="text-base font-semibold">想把自己的题单分享到市场？</h2>
            <p className="text-sm text-muted-foreground">
              在题单编辑器中发起公开上架，平台审核通过后会出现在这里；作者展示名与许可由你选择。
            </p>
          </div>
          <Button asChild>
            <Link href="/register">注册教练账号</Link>
          </Button>
        </div>
      </section>
    </>
  );
}
