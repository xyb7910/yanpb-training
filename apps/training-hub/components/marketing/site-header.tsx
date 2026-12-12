"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { Button } from "@yanpb/ui";
import { Brand } from "@/components/shell/brand";
import { ThemeToggle } from "@/components/theme/theme-toggle";

const NAV_LINKS = [
  { href: "/", label: "首页" },
  { href: "/marketplace", label: "题单市场" },
  { href: "/pricing", label: "套餐与定价" },
  { href: "/#capabilities", label: "训练工作台" },
] as const;

/** 公共站顶部导航（品牌 + 导航 + 主题切换 + 登录/注册）。 */
export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();

  return (
    <header
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          setOpen(false);
          trigger.current?.focus();
        }
      }}
      className="sticky top-0 z-40 border-b border-border/70 bg-card/95 backdrop-blur"
    >
      <div className="page-container flex h-16 items-center justify-between gap-1 lg:h-[74px]">
        <Brand />

        <nav aria-label="主导航" className="hidden items-center gap-6 lg:flex lg:gap-10">
          {NAV_LINKS.map((link) => {
            const active = link.href === pathname || pathname.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={
                  active
                    ? "border-b-2 border-primary py-2 text-[15px] font-semibold text-primary"
                    : "border-b-2 border-transparent py-2 text-[15px] text-muted-foreground transition-colors hover:text-primary"
                }
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center sm:gap-2">
          <ThemeToggle />
          {signedIn ? (
            <Button asChild size="sm" className="px-1.5 sm:px-4">
              <Link href="/workspace">工作区</Link>
            </Button>
          ) : (
            <>
              <Button variant="ghost" size="sm" asChild className="px-1 text-sm sm:px-4">
                <Link href="/login">登录</Link>
              </Button>
              <Button size="sm" asChild className="hidden h-10 px-5 text-sm sm:inline-flex">
                <Link href="/register">免费注册</Link>
              </Button>
            </>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label={open ? "关闭导航菜单" : "打开导航菜单"}
            ref={trigger}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X className="size-4" /> : <Menu className="size-4" />}
          </Button>
        </div>
      </div>

      {open ? (
        <div className="border-t border-border bg-background lg:hidden">
          <nav aria-label="移动端导航" className="page-container flex flex-col gap-1 py-3">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-md px-3 py-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {link.label}
              </Link>
            ))}
            <Link
              href={signedIn ? "/student/profile" : "/register"}
              onClick={() => setOpen(false)}
              className="rounded-md px-3 py-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {signedIn ? "个人资料" : "免费注册"}
            </Link>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
