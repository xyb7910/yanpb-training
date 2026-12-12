import Link from "next/link";
import { Compass } from "lucide-react";
import { Button, EmptyState } from "@yanpb/ui";

export default function MarketplaceDetailNotFound() {
  return (
    <div className="page-container py-16">
      <div className="mx-auto max-w-xl">
        <EmptyState
          icon={<Compass className="size-5" />}
          title="公开题单不存在或已下架"
          description="该题单可能未通过审核、已被作者下架，或链接已失效。公开市场只展示审核通过的题单版本。"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild>
                <Link href="/marketplace">浏览题单市场</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/">返回首页</Link>
              </Button>
            </div>
          }
        />
      </div>
    </div>
  );
}
