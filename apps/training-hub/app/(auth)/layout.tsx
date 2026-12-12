import Link from "next/link";
import type { Metadata } from "next";
import { Alert } from "@yanpb/ui";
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
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-grid opacity-50" />
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[46rem] -translate-x-1/2 rounded-full bg-primary/15 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-48 right-0 h-80 w-[32rem] rounded-full bg-accent/10 blur-3xl"
      />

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

      <main className="relative flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md space-y-4">
          {!configured ? (
            <Alert variant="warning" title="平台尚未连接数据库">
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
