import Link from "next/link";
import { Button, EmptyState } from "@yanpb/ui";

/** 未配置 Supabase 时的明确提示（公共页不依赖登录，但市场数据需要数据库）。 */
export function MarketplaceNotConfigured() {
  return (
    <div className="page-container py-12">
      <EmptyState
        title="题单市场暂不可用"
        description="暂时无法加载公开题单，请稍后再试。"
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link href="/">返回首页</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/marketplace">重试</Link>
            </Button>
          </div>
        }
      />
    </div>
  );
}
