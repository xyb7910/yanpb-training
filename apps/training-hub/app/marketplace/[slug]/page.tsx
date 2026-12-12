import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert, Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Separator } from "@yanpb/ui";
import { ITEM_TYPE_LABELS, ITEM_TYPE_VARIANTS } from "@yanpb/shared-types";
import { canAuthorContent } from "@yanpb/auth-helpers";
import { formatDate } from "@/lib/format";
import { hasSupabaseEnv } from "@/lib/env";
import { CopyPublicationForm } from "@/features/marketplace/copy-publication-form";
import { FavoriteButton } from "@/features/marketplace/favorite-button";
import { licenseFullLabel } from "@/features/marketplace/constants";
import { MarketplaceNotConfigured } from "@/features/marketplace/marketplace-not-configured";
import {
  getMarketplaceDetail,
  getMarketplaceViewer,
  type MarketplaceProblem,
} from "@/features/marketplace/queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "公开题单详情",
  description: "查看公开题单的分组与题目列表，登录后可收藏或复制到你所在的机构。",
};

function difficultyText(entry: MarketplaceProblem): string {
  const problem = entry.problem;
  if (!problem) return "—";
  if (problem.difficulty_internal !== null) return `难度 ${problem.difficulty_internal}/10`;
  if (problem.difficulty_original) return `难度 ${problem.difficulty_original}`;
  return "难度未标注";
}

function ProblemRow({ index, entry }: { index: number; entry: MarketplaceProblem }) {
  const problem = entry.problem;

  return (
    <div className="flex flex-col gap-2 rounded-md border border-border/70 bg-card px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-2">
        <span className="w-6 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{index}</span>
        <Badge variant="outline" className="shrink-0">
          {problem?.platformLabel ?? "题目信息不可见"}
        </Badge>
        {problem ? (
          <a
            href={problem.url}
            target="_blank"
            rel="noopener noreferrer"
            className="min-w-0 truncate text-sm font-medium transition-colors hover:text-primary hover:underline"
          >
            {problem.title}
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">{problem.external_id}</span>
          </a>
        ) : (
          <span className="truncate text-sm text-muted-foreground">该题目的公开信息不完整</span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2 pl-8 text-xs text-muted-foreground sm:pl-0">
        <span className="tabular-nums">{difficultyText(entry)}</span>
        <Badge variant={ITEM_TYPE_VARIANTS[entry.item.item_type]}>{ITEM_TYPE_LABELS[entry.item.item_type]}</Badge>
      </div>
    </div>
  );
}

export default async function MarketplaceDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  if (!hasSupabaseEnv()) return <MarketplaceNotConfigured />;

  const result = await getMarketplaceDetail(slug);
  if (!result.ok) {
    if (result.kind === "not_found") notFound();
    return (
      <div className="page-container py-12">
        <div className="mx-auto max-w-xl space-y-3">
          <Alert variant="error" title="题单加载失败">
            {result.message}
          </Alert>
          <Button asChild variant="outline">
            <Link href="/marketplace">返回题单市场</Link>
          </Button>
        </div>
      </div>
    );
  }

  const { publication, version, authorName, sections, ungrouped, problemCount } = result.data;
  const viewer = await getMarketplaceViewer(publication.training_set_id);
  const eligibleMemberships = viewer.memberships.filter((membership) => canAuthorContent(membership.role));
  const loginHref = `/login?next=${encodeURIComponent(`/marketplace/${publication.slug}`)}`;
  const publishedAt = version.published_at ?? publication.reviewed_at ?? publication.updated_at;
  const visibleSections = sections.filter((section) => section.items.length > 0);

  return (
    <div className="page-container py-8 sm:py-10">
      <nav aria-label="面包屑" className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        <Link href="/" className="transition-colors hover:text-foreground">
          首页
        </Link>
        <span aria-hidden>/</span>
        <Link href="/marketplace" className="transition-colors hover:text-foreground">
          题单市场
        </Link>
        <span aria-hidden>/</span>
        <span className="truncate text-foreground/80">{publication.title}</span>
      </nav>

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <header className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {publication.category ? <Badge variant="secondary">{publication.category}</Badge> : <Badge variant="outline">未分类</Badge>}
              <Badge variant="outline">v{version.version_no}</Badge>
              <Badge variant="outline">{licenseFullLabel(publication.license)}</Badge>
              <Badge variant="success">已上架</Badge>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{publication.title}</h1>
            <p className="text-sm text-muted-foreground">
              作者：{authorName ?? "作者未公开"} · 公开版本 v{version.version_no} · {problemCount} 道题 · 上架于{" "}
              {formatDate(publishedAt)}
            </p>
            {publication.summary?.trim() ? (
              <p className="max-w-3xl text-sm leading-relaxed whitespace-pre-line text-muted-foreground">{publication.summary}</p>
            ) : null}
          </header>

          <Separator />

          <section className="space-y-4">
            {problemCount === 0 ? (
              <EmptyState
                title="该公开题单暂无题目"
                description="作者可能移除了题目或版本内容为空。你可以稍后再来看看。"
                action={
                  <Button asChild variant="outline">
                    <Link href="/marketplace">返回市场</Link>
                  </Button>
                }
              />
            ) : (
              <>
                {visibleSections.map((section) => (
                  <div key={section.section.id} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-semibold">{section.section.title}</h2>
                      <span className="text-xs text-muted-foreground">{section.items.length} 题</span>
                    </div>
                    <div className="space-y-1.5">
                      {section.items.map((entry, index) => (
                        <ProblemRow key={entry.item.id} index={index + 1} entry={entry} />
                      ))}
                    </div>
                  </div>
                ))}

                {ungrouped.length > 0 ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-semibold">未分组题目</h2>
                      <span className="text-xs text-muted-foreground">{ungrouped.length} 题</span>
                    </div>
                    <div className="space-y-1.5">
                      {ungrouped.map((entry, index) => (
                        <ProblemRow key={entry.item.id} index={index + 1} entry={entry} />
                      ))}
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </section>

          <p className="text-xs text-muted-foreground">
            题目链接指向外部 OJ，将在新标签页打开。平台不代为登录外部 OJ，也不自研判题；训练成绩以教练审核为准。
          </p>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">使用这份题单</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {viewer.signedIn ? (
                <FavoriteButton trainingSetId={publication.training_set_id} isFavorite={viewer.isFavorite} />
              ) : (
                <div className="space-y-2">
                  <Button asChild variant="outline" className="w-full">
                    <Link href={loginHref}>登录后收藏</Link>
                  </Button>
                  <p className="text-xs text-muted-foreground">登录后可收藏题单，或复制到你的机构继续编辑与分发。</p>
                </div>
              )}

              <Separator />

              {!viewer.signedIn ? (
                <div className="space-y-2">
                  <Button asChild className="w-full">
                    <Link href={loginHref}>登录后复制到我的机构</Link>
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    还没有账号？
                    <Link href="/register" className="ml-1 text-primary hover:underline">
                      免费注册
                    </Link>
                  </p>
                </div>
              ) : !viewer.canCopy ? (
                <div className="space-y-2">
                  <Alert variant="info" title="当前账号不能复制">
                    {viewer.memberships.length === 0
                      ? "你还没有加入任何机构。复制题单需要先创建或加入机构。"
                      : "只有机构所有者、管理员或教练可以把公开题单复制到机构。"}
                  </Alert>
                  {viewer.memberships.length === 0 ? (
                    <Button asChild variant="outline" className="w-full">
                      <Link href="/org/new">创建机构</Link>
                    </Button>
                  ) : null}
                </div>
              ) : (
                <CopyPublicationForm
                  publicationId={publication.id}
                  targetLabel={eligibleMemberships.length === 1 ? `机构「${eligibleMemberships[0]?.name ?? ""}」` : "我的机构"}
                  multipleOrgs={eligibleMemberships.length > 1}
                />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">题单信息</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="space-y-2 text-sm">
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">公开版本</dt>
                  <dd className="text-right font-medium">v{version.version_no}</dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">题目数量</dt>
                  <dd className="text-right font-medium tabular-nums">{problemCount} 题</dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">分组数量</dt>
                  <dd className="text-right font-medium tabular-nums">{visibleSections.length + (ungrouped.length > 0 ? 1 : 0)} 个</dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">许可</dt>
                  <dd className="text-right font-medium">{licenseFullLabel(publication.license)}</dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">作者</dt>
                  <dd className="text-right font-medium">{authorName ?? "未公开"}</dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">上架时间</dt>
                  <dd className="text-right font-medium">{formatDate(publishedAt)}</dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">最后更新</dt>
                  <dd className="text-right font-medium">{formatDate(publication.updated_at)}</dd>
                </div>
                {version.note?.trim() ? (
                  <div className="border-t border-border/70 pt-2">
                    <dt className="text-muted-foreground">版本说明</dt>
                    <dd className="mt-1 whitespace-pre-line text-muted-foreground">{version.note}</dd>
                  </div>
                ) : null}
              </dl>
            </CardContent>
          </Card>

          <p className="text-xs text-muted-foreground">
            公开市场仅展示题单版本、作者展示名与许可；机构成员、学生与内部批注不会出现在这里。
          </p>
        </aside>
      </div>
    </div>
  );
}
