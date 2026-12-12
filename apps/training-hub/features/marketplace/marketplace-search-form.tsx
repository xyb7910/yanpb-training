import Link from "next/link";
import { Search } from "lucide-react";
import { Button, Input } from "@yanpb/ui";

/** 市场搜索表单（GET 提交，无需客户端 JS 即可工作）。 */
export function MarketplaceSearchForm({ query, category }: { query?: string; category?: string }) {
  return (
    <form
      action="/marketplace"
      method="get"
      role="search"
      className="flex flex-col gap-2 sm:flex-row sm:items-center"
    >
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          name="q"
          defaultValue={query ?? ""}
          placeholder="搜索题单标题或简介…"
          aria-label="搜索公开题单"
          maxLength={120}
          className="h-11 bg-card pl-9"
        />
      </div>
      {category ? <input type="hidden" name="category" value={category} /> : null}
      <Button type="submit" className="h-11">
        搜索
      </Button>
      {query || category ? (
        <Button type="button" variant="ghost" asChild>
          <Link href="/marketplace">清除筛选</Link>
        </Button>
      ) : null}
    </form>
  );
}
