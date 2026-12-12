import Link from "next/link";
import { Badge, Card, CardContent, CardFooter, CardHeader, CardTitle } from "@yanpb/ui";
import { formatDate } from "@/lib/format";
import { licenseShortLabel } from "@/features/marketplace/constants";
import type { MarketplaceCardItem } from "@/features/marketplace/schemas";

/** 市场题单卡片：只展示公开字段（标题/摘要/分类/许可/作者展示名/版本/题数/时间）。 */
export function PublicationCard({ item }: { item: MarketplaceCardItem }) {
  const metaDate = item.publishedAt ?? item.updatedAt;

  return (
    <Card className="relative flex h-full flex-col rounded-xl transition-colors hover:border-primary">
      <CardHeader className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {item.category ? (
            <Badge variant="secondary">{item.category}</Badge>
          ) : (
            <Badge variant="outline">未分类</Badge>
          )}
          {item.versionNo ? <Badge variant="outline">v{item.versionNo}</Badge> : null}
          <Badge variant="outline">{licenseShortLabel(item.license)}</Badge>
        </div>
        <CardTitle className="text-lg leading-snug">
          <Link
            href={`/marketplace/${item.slug}`}
            className="transition-colors after:absolute after:inset-0 hover:text-primary"
          >
            {item.title}
          </Link>
        </CardTitle>
        <p className="line-clamp-2 min-h-10 text-sm text-muted-foreground">
          {item.summary?.trim() ? item.summary : "作者未填写简介。"}
        </p>
      </CardHeader>

      <CardContent className="mt-auto">
        <p className="text-xs text-muted-foreground">
          {item.itemCount !== null ? `共 ${item.itemCount} 道题` : "题数见详情"}
        </p>
      </CardContent>

      <CardFooter className="flex-wrap gap-x-2 gap-y-1 border-t border-border/60 pt-3 text-xs text-muted-foreground">
        <span>{item.authorName ?? "作者未公开"}</span>
        {metaDate ? (
          <>
            <span aria-hidden>·</span>
            <span>
              {item.publishedAt
                ? `上架于 ${formatDate(item.publishedAt)}`
                : `更新于 ${formatDate(metaDate)}`}
            </span>
          </>
        ) : null}
      </CardFooter>
    </Card>
  );
}
