import Link from "next/link";
export function SiteFooter() {
  return (
    <footer className="border-t bg-card">
      <div className="page-container flex flex-wrap items-center justify-between gap-4 py-7 text-sm text-muted-foreground">
        <span>© {new Date().getFullYear()} Yanpb Training Hub</span>
        <nav aria-label="页脚" className="flex flex-wrap gap-5 [&_a:hover]:text-primary">
          <Link href="/marketplace">题单市场</Link>
          <Link href="/pricing">套餐与定价</Link>
          <Link href="/forgot-password">找回密码</Link>
        </nav>
      </div>
    </footer>
  );
}
