import Link from "next/link";
import { Bell, BellOff } from "lucide-react";
import { Alert, Badge, Button, EmptyState, PageHeader } from "@yanpb/ui";
import { requireUser } from "@/lib/auth/session";
import { formatDateTime, formatRelative } from "@/lib/format";
import { getMyNotifications } from "@/features/student/queries";
import { MarkNotificationReadButton } from "@/features/student/components/mark-notification-read-button";

export const dynamic = "force-dynamic";

export const metadata = { title: "通知" };

export default async function StudentNotificationsPage() {
  const { user } = await requireUser();
  const result = await getMyNotifications(user.id, 50);
  const unreadCount = result.rows.filter((row) => !row.read_at).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="通知"
        description="任务分发、审核结果与系统提醒。未读通知会显示在左侧导航的徽标上。"
        breadcrumb={[{ label: "学生端", href: "/student/home" }, { label: "通知" }]}
        actions={<Badge variant={unreadCount > 0 ? "warning" : "outline"}>{unreadCount} 条未读</Badge>}
      />

      {result.error ? (
        <Alert variant="error" title="通知加载失败">
          {result.error}
        </Alert>
      ) : null}

      {result.rows.length === 0 ? (
        <EmptyState
          icon={<BellOff className="size-5" />}
          title="暂无通知"
          description="教练分发任务或完成审核后，你会在这里收到通知。"
          action={
            <Button variant="outline" asChild>
              <Link href="/student/tasks">去我的任务</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-2">
          {result.rows.map((notification) => {
            const unread = !notification.read_at;
            const linkUrl = notification.link_url;
            const internal = Boolean(linkUrl && linkUrl.startsWith("/"));
            return (
              <div
                key={notification.id}
                className={
                  unread
                    ? "space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-4"
                    : "space-y-2 rounded-lg border border-border bg-card p-4"
                }
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <p className="flex items-center gap-1.5 text-sm font-medium">
                      <Bell className={unread ? "size-3.5 text-primary" : "size-3.5 text-muted-foreground"} />
                      {notification.title}
                      {unread ? <Badge variant="warning">未读</Badge> : null}
                    </p>
                    {notification.body ? <p className="text-sm text-muted-foreground">{notification.body}</p> : null}
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(notification.created_at)} · {formatRelative(notification.created_at)}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {linkUrl ? (
                      internal ? (
                        <Button variant="outline" size="sm" asChild>
                          <Link href={linkUrl}>查看</Link>
                        </Button>
                      ) : (
                        <Button variant="outline" size="sm" asChild>
                          <a href={linkUrl} target="_blank" rel="noreferrer noopener">
                            查看
                          </a>
                        </Button>
                      )
                    ) : null}
                    {unread ? <MarkNotificationReadButton notificationId={notification.id} /> : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
