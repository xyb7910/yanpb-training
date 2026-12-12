import Link from "next/link";
import { cn } from "@yanpb/ui";
import { MARKETPLACE_CATEGORIES } from "@/features/marketplace/constants";

function buildHref(query: string | undefined, category: string | undefined): string {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (category) params.set("category", category);
  const search = params.toString();
  return search ? `/marketplace?${search}` : "/marketplace";
}

const chipClass =
  "inline-flex h-7 items-center rounded-full border px-3 text-xs transition-colors hover:bg-muted";
const activeChipClass = "border-primary/40 bg-primary/10 text-primary";

/** 市场分类筛选（链接式，保留当前搜索词）。 */
export function MarketplaceCategoryFilter({ query, activeCategory }: { query?: string; activeCategory?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="按分类筛选">
      <span className="text-xs text-muted-foreground">分类</span>
      <Link href={buildHref(query, undefined)} className={cn(chipClass, !activeCategory && activeChipClass)}>
        全部
      </Link>
      {MARKETPLACE_CATEGORIES.map((category) => (
        <Link
          key={category}
          href={buildHref(query, category)}
          aria-current={activeCategory === category ? "true" : undefined}
          className={cn(chipClass, activeCategory === category && activeChipClass)}
        >
          {category}
        </Link>
      ))}
    </div>
  );
}
