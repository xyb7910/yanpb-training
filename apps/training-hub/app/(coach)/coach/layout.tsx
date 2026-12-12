import type { ReactNode } from "react";
import { isOrgManager } from "@yanpb/auth-helpers";
import { AppShell } from "@/components/shell/app-shell";
import type { NavSection } from "@/components/shell/nav-types";
import { CoachAccessDenied } from "@/features/problems/components/access-denied";

import { getMyMemberships, requireUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/**
 * Coach route-group layout.
 *
 * Access rule (display-level, RLS remains authoritative): the user must belong to
 * at least one organization either as a manager (owner / admin / coach) or as an
 * assistant. Assistants get read-only areas (assignment review queue); every
 * authoring page still checks `isOrgManager` server-side before writing, and the
 * database RLS/RPC decide in the end. Students and outsiders see a no-permission
 * screen instead of the workspace.
 */
export default async function CoachLayout({ children }: { children: ReactNode }) {
  const { user, profile } = await requireUser();
  const memberships = await getMyMemberships();
  const canAccessCoachArea = memberships.some(
    (membership) => isOrgManager(membership.role) || membership.role === "assistant",
  );

  if (!canAccessCoachArea) {
    return <CoachAccessDenied memberships={memberships} />;
  }

  const current = memberships.find((m) => isOrgManager(m.role) || m.role === "assistant");

  const nav: NavSection[] = [
    {
      title: "教练工作台",
      items: [
        { href: "/coach/dashboard", label: "概览", icon: "dashboard" },
        { href: "/coach/problems", label: "题库", icon: "problems" },
        { href: "/coach/training-sets", label: "题单", icon: "sets" },
        { href: "/coach/assignments", label: "任务", icon: "assignments" },
        { href: "/coach/submissions", label: "提交审核", icon: "submissions" },
      ],
    },
    {
      title: "赛事与分析",
      items: [
        { href: "/coach/contests", label: "模拟赛", icon: "contests" },
        { href: "/coach/analytics", label: "分析", icon: "analytics" },
      ],
    },
  ];

  if (current?.role === "assistant") {
    for (const section of nav)
      section.items = section.items.filter(
        (item) =>
          item.icon === "submissions" || item.icon === "analytics" || item.icon === "contests",
      );
  }
  return (
    <AppShell
      nav={nav}
      user={{
        name: profile?.display_name ?? user.email ?? "用户",
        email: user.email,
        avatarUrl: profile?.avatar_url ?? null,
      }}
      memberships={memberships}
      org={current ?? null}
      profileHref="/student/profile"
    >
      {children}
    </AppShell>
  );
}
