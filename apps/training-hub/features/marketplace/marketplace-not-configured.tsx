import Link from "next/link";
import { Alert, Button, EmptyState } from "@yanpb/ui";
import { SUPABASE_NOT_CONFIGURED_MESSAGE } from "@/features/auth/error-messages";

/** 未配置 Supabase 时的明确提示（公共页不依赖登录，但市场数据需要数据库）。 */
export function MarketplaceNotConfigured() {
  return (
    <div className="page-container py-12">
      <EmptyState
        title="题单市场暂不可用"
        description="市场数据来自数据库，当前部署尚未配置 Supabase 连接。"
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link href="/">返回首页</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/pricing">查看套餐</Link>
            </Button>
          </div>
        }
      />
      <div className="mx-auto mt-6 max-w-2xl">
        <Alert variant="warning" title="给管理员：补齐环境变量">
          {SUPABASE_NOT_CONFIGURED_MESSAGE}
        </Alert>
      </div>
    </div>
  );
}
