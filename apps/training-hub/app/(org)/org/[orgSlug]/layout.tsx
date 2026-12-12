import type { ReactNode } from "react";
import { Alert } from "@yanpb/ui";
import { isOrgAdmin, isOrgManager } from "@yanpb/auth-helpers";
import { AppShell } from "@/components/shell/app-shell";
import type { NavItem, NavSection } from "@/components/shell/nav-types";
import { getActiveOrgContext, getMyMemberships, requireUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/**
 * Organization workspace shell. `getActiveOrgContext` resolves the tenant from
 * the URL slug and 404s for non-members, so cross-tenant access never renders.
 */
export default async function OrgLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await requireUser();
  const ctx = await getActiveOrgContext(orgSlug);
  const memberships = await getMyMemberships();

  const basePath = `/org/${ctx.org.slug}`;
  const navItems: NavItem[] = [
    { href: `${basePath}/dashboard`, label: "概览", icon: "dashboard" },
    { href: `${basePath}/members`, label: "成员", icon: "users" },
    { href: `${basePath}/classes`, label: "班级", icon: "classes" },
  ];
  if (isOrgManager(ctx.role)) {
    navItems.push({ href: `${basePath}/invites`, label: "邀请", icon: "invites" });
  }
  if (isOrgAdmin(ctx.role)) {
    navItems.push({ href: `${basePath}/settings`, label: "设置", icon: "settings" });
  }

  const nav: NavSection[] = [{ title: "机构后台", items: navItems }];

  const displayName = session.profile?.display_name ?? session.user.email ?? "用户";
  const footerNote =
    memberships.length > 1
      ? "可在左侧顶部切换到其他机构。"
      : isOrgManager(ctx.role)
        ? "邀请成员加入机构，或创建班级开始分层训练。"
        : "如需更多权限，请联系机构管理员。";

  return (
    <AppShell
      nav={nav}
      user={{
        name: displayName,
        email: session.user.email,
        avatarUrl: session.profile?.avatar_url ?? null,
      }}
      memberships={memberships}
      org={{ name: ctx.org.name, slug: ctx.org.slug }}
      footerNote={footerNote}
    >
      {ctx.org.status === "suspended" ? (
        <Alert variant="warning" title="机构已停用" className="mb-4">
          该机构已被平台管理员停用，当前仅可查看历史数据，创建与修改操作将被拒绝。
        </Alert>
      ) : null}
      {children}
    </AppShell>
  );
}
