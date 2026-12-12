import { AppShell } from "@/components/shell/app-shell";
import type { NavSection } from "@/components/shell/nav-types";
import { getMyMemberships, requireUser } from "@/lib/auth/session";
import { getUnreadNotificationCount } from "@/features/student/queries";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "学生训练中心",
};

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const { user, profile } = await requireUser();
  const memberships = await getMyMemberships();
  const unreadCount = await getUnreadNotificationCount(user.id);

  const nav: NavSection[] = [
    {
      title: "学生训练中心",
      items: [
        { href: "/student/home", label: "训练中心", icon: "home", exact: true },
        { href: "/student/tasks", label: "我的任务", icon: "tasks" },
        { href: "/student/submissions", label: "提交记录", icon: "submissions" },
        { href: "/student/history", label: "训练历史", icon: "history" },
        { href: "/student/calendar", label: "训练日历", icon: "calendar" },
        { href: "/student/profile", label: "个人资料", icon: "profile", exact: true },
      ],
    },
    {
      title: "消息",
      items: [
        {
          href: "/student/notifications",
          label: "通知",
          icon: "notifications",
          badge: unreadCount > 0 ? unreadCount : undefined,
        },
      ],
    },
  ];

  return (
    <AppShell
      nav={nav}
      user={{
        name: profile?.display_name ?? user.email ?? "同学",
        email: user.email,
        avatarUrl: profile?.avatar_url ?? null,
      }}
      memberships={memberships}
      profileHref="/student/profile"
      footerNote={
        memberships.length > 0
          ? undefined
          : "你还没有加入任何机构。请联系教练获取邀请码，加入机构后即可看到训练任务。"
      }
    >
      {children}
    </AppShell>
  );
}
