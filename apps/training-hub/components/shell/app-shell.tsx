import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import type { MembershipSummary } from "@/lib/auth/session";
import { Brand } from "./brand";
import { MobileNav } from "./mobile-nav";
import { OrgSwitcher } from "./org-switcher";
import { SidebarNav } from "./sidebar-nav";
import { UserMenu } from "./user-menu";
import type { NavSection } from "./nav-types";

export type AppShellProps = {
  nav: NavSection[];
  children: ReactNode;
  user: { name: string; email: string | null; avatarUrl: string | null };
  memberships: MembershipSummary[];
  org?: { name: string; slug: string } | null;
  profileHref?: string;
  footerNote?: string;
};

export function AppShell({
  nav,
  children,
  user,
  memberships,
  org,
  profileHref = "/student/profile",
  footerNote,
}: AppShellProps) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-border bg-card/50 lg:flex">
        <div className="flex h-16 items-center border-b border-border px-4">
          <Brand />
        </div>
        <div className="px-3 py-4">
          <OrgSwitcher current={org ?? null} memberships={memberships} />
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          <SidebarNav sections={nav} />
        </div>
        <div className="border-t border-border p-3">
          {footerNote ? <p className="mb-2 px-2 text-[11px] leading-relaxed text-muted-foreground">{footerNote}</p> : null}
          <div className="flex items-center gap-1">
            <div className="min-w-0 flex-1">
              <UserMenu name={user.name} email={user.email} avatarUrl={user.avatarUrl} profileHref={profileHref} />
            </div>
            <ThemeToggle />
          </div>
        </div>
      </aside>

      <div className="flex min-h-dvh flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-2 border-b border-border bg-background/85 px-4 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2">
            <MobileNav sections={nav} />
            <Brand compact />
          </div>
          <div className="flex items-center gap-1">
            <ThemeToggle />
          </div>
        </header>
        <main className="flex-1">
          <div className="page-container py-6 lg:py-8">{children}</div>
        </main>
      </div>
    </div>
  );
}
