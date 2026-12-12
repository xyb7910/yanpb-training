"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Bell, BellOff, Check, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import type { NotificationRow } from "@yanpb/database-types";
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { formatRelative } from "@/lib/format";
import { markNotificationReadAction } from "./actions";

function isInternalLink(url: string | null): url is string {
  return Boolean(url && url.startsWith("/"));
}

function isExternalLink(url: string | null): url is string {
  return Boolean(url && /^https?:\/\//i.test(url));
}

/**
 * 通知铃铛（client）。
 * - 初始数据由 RSC 通过 `getNotifications()` 传入（客户端不直接访问数据库）；
 * - 点击条目：调 Server Action → `training.mark_notification_read`，再跳转 link_url。
 *
 * 接入 coach/layout.tsx 的建议（当前布局由 coach-a 维护，本组件未写入布局）：
 * 在 layout 中 `const notifications = await getNotifications();`，并在 AppShell 的
 * 用户菜单旁/CD 渲染 `<NotificationBell items={...} unreadCount={...} />`；
 * 该组件本身无路由依赖，可被任何 shell 复用。
 */
export function NotificationBell({
  items,
  unreadCount,
  error,
}: {
  items: NotificationRow[];
  unreadCount: number;
  error?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [optimisticRead, setOptimisticRead] = useState<string[]>([]);
  const openedRef = useRef(false);

  const readSet = useMemo(() => new Set(optimisticRead), [optimisticRead]);
  // 服务端 unreadCount 可能覆盖最近 10 条之外的通知，因此用「本次已读条数」扣减。
  const justReadCount = useMemo(
    () => items.filter((item) => !item.read_at && readSet.has(item.id)).length,
    [items, readSet],
  );
  const totalUnread = Math.max(0, unreadCount - justReadCount);

  function openNotification(item: NotificationRow) {
    if (openedRef.current) return;
    openedRef.current = true;

    const navigate = () => {
      if (isInternalLink(item.link_url)) router.push(item.link_url);
      else if (isExternalLink(item.link_url))
        window.open(item.link_url, "_blank", "noopener,noreferrer");
      openedRef.current = false;
    };

    if (item.read_at || readSet.has(item.id)) {
      navigate();
      return;
    }

    setOptimisticRead((previous) => [...previous, item.id]);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("notification_id", item.id);
      const result = await markNotificationReadAction(IDLE_ACTION_STATE, formData);
      if (result.status === "error") toast.error(result.message);
      navigate();
      router.refresh();
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" aria-label="通知中心" className="relative">
          <Bell className="size-4" />
          {totalUnread > 0 ? (
            <span className="absolute -top-1.5 -right-1.5 inline-flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-destructive-foreground">
              {totalUnread > 99 ? "99+" : totalUnread}
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between px-3 py-2">
          <DropdownMenuLabel className="px-0 py-0">通知中心</DropdownMenuLabel>
          {totalUnread > 0 ? (
            <Badge variant="warning">{totalUnread} 条未读</Badge>
          ) : (
            <Badge variant="outline">全部已读</Badge>
          )}
        </div>
        <DropdownMenuSeparator />
        {error ? (
          <p className="px-3 py-4 text-xs text-destructive">通知加载失败：{error}</p>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-3 py-6 text-center">
            <BellOff className="size-5 text-muted-foreground" />
            <p className="text-xs text-muted-foreground">暂无通知</p>
          </div>
        ) : (
          <ul className="max-h-80 overflow-y-auto py-1">
            {items.map((item) => {
              const unread = !item.read_at && !readSet.has(item.id);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => openNotification(item)}
                    className="flex w-full items-start gap-2 px-3 py-2 text-left transition-colors hover:bg-muted/60 disabled:cursor-progress"
                  >
                    <span
                      className={`mt-1.5 size-2 shrink-0 rounded-full ${unread ? "bg-primary" : "bg-transparent"}`}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate text-sm ${unread ? "font-medium" : "text-muted-foreground"}`}
                      >
                        {item.title}
                      </span>
                      {item.body ? (
                        <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">
                          {item.body}
                        </span>
                      ) : null}
                      <span className="mt-1 block text-[11px] text-muted-foreground">
                        {formatRelative(item.created_at)}
                      </span>
                    </span>
                    {isExternalLink(item.link_url) ? (
                      <ExternalLink className="mt-1 size-3.5 shrink-0 text-muted-foreground" />
                    ) : null}
                    {unread ? (
                      <Check className="mt-1 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <DropdownMenuSeparator />
        <div className="px-3 py-2 text-center text-xs text-muted-foreground">
          {items.length === 0 ? (
            "任务发布与审核结果会在这里提醒你"
          ) : (
            <Link href="/coach/submissions" className="text-primary hover:underline">
              前往提交审核队列
            </Link>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
