import type { ReactNode } from "react";
import { isPlatformAdmin } from "@yanpb/auth-helpers";
import { PLATFORM_ROLE_LABELS, type PlatformRoleName } from "@yanpb/shared-types";
import { AppShell } from "@/components/shell/app-shell";
import type { NavSection } from "@/components/shell/nav-types";
import { getMyMemberships, requirePlatformStaff } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

const NAV: NavSection[] = [
  {
    title: "平台管理",
    items: [
      { href: "/admin/dashboard", label: "概览", icon: "dashboard" },
      { href: "/admin/organizations", label: "机构", icon: "orgs" },
      { href: "/admin/users", label: "用户", icon: "users" },
      { href: "/admin/marketplace", label: "市场审核", icon: "marketplace" },
      { href: "/admin/reports", label: "报表", icon: "reports" },
      { href: "/admin/audit-logs", label: "审计日志", icon: "audit" },
    ],
  },
];

export default async function AdminLayout({ children }: { children: ReactNode }) {
  // `/admin/**` is staff-only: platform_admin and support. Anyone else gets a 404.
  const { user, profile, roles } = await requirePlatformStaff();
  const memberships = await getMyMemberships();

  const canManage = isPlatformAdmin(roles);
  const roleLabels =
    roles
      .map((role) => PLATFORM_ROLE_LABELS[role as PlatformRoleName] ?? role)
      .join(" / ") || "未知角色";

  return (
    <AppShell
      nav={NAV}
      user={{
        name: profile?.display_name ?? user.email ?? "平台成员",
        email: user.email,
        avatarUrl: profile?.avatar_url ?? null,
      }}
      memberships={memberships}
      profileHref="/admin/dashboard"
      footerNote={`当前平台角色：${roleLabels}${canManage ? "（可执行管理操作）" : "（只读，管理操作已隐藏且在服务端拒绝）"}`}
    >
      {children}
    </AppShell>
  );
}
