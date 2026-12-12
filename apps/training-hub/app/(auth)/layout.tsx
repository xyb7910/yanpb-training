import Link from "next/link";
import type { Metadata } from "next";
import { Alert } from "@yanpb/ui";
import { ProductPreview } from "@/components/marketing/product-preview";
import { Brand } from "@/components/shell/brand";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { hasSupabaseEnv } from "@/lib/env";
import { SUPABASE_NOT_CONFIGURED_MESSAGE } from "@/features/auth/error-messages";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const configured = hasSupabaseEnv();

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <header className="relative">
        <div className="page-container flex h-16 items-center justify-between">
          <Brand />
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="hidden text-sm text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
            >
              返回首页
            </Link>
            <Link
              href="/marketplace"
              className="hidden text-sm text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
            >
              题单市场
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="page-container grid flex-1 items-center justify-items-center gap-6 py-8 lg:grid-cols-2">
        <aside className="training-stage hidden w-full max-w-lg overflow-hidden rounded-2xl p-8 lg:block">
          <ProductPreview />
          <h2 className="mt-4 text-2xl font-semibold">信息学竞赛训练平台</h2>
          <p className="mt-3 text-sm leading-6">
            教练可以组题、分发和审核。学生使用邀请码加入班级后，就能领取任务并登记 OJ 提交。
          </p>
        </aside>
        <div className="w-full max-w-md space-y-4">
          {!configured ? (
            <Alert variant="warning" title="暂时无法连接">
              {SUPABASE_NOT_CONFIGURED_MESSAGE}
            </Alert>
          ) : null}
          {children}
        </div>
      </main>

      <footer className="relative border-t border-border/60 py-6">
        <div className="page-container flex flex-col items-center justify-between gap-2 text-center text-xs text-muted-foreground sm:flex-row sm:text-left">
          <p>Yanpb Training Hub · 信息学竞赛训练管理平台</p>
          <p>登录即表示你同意平台的使用约定；账号问题请联系所在机构管理员。</p>
        </div>
      </footer>
    </div>
  );
}
