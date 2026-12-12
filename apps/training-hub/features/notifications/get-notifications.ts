/**
 * 通知中心服务端查询（RSC 专用）。
 * 数据源：`training.notifications`（RLS：只能读自己的通知）。
 */
import type { NotificationRow } from "@yanpb/database-types";
import { getSession } from "@/lib/auth/session";
import { toUserMessage } from "@/lib/errors";
import { createTrainingClient } from "@/lib/supabase/server";

export type NotificationSummary = {
  items: NotificationRow[];
  unreadCount: number;
  /** 查询失败时的中文错误；页面应降级展示，不阻塞主内容。 */
  error?: string;
};

export const NOTIFICATION_PREVIEW_LIMIT = 10;

/** 最近 N 条通知 + 未读数（默认 10 条）。 */
export async function getNotifications(
  limit = NOTIFICATION_PREVIEW_LIMIT,
): Promise<NotificationSummary> {
  const session = await getSession();
  if (!session) return { items: [], unreadCount: 0 };

  try {
    const training = await createTrainingClient();
    const [listResult, unreadResult] = await Promise.all([
      training
        .from("notifications")
        .select("*")
        .eq("user_id", session.user.id)
        .order("created_at", { ascending: false })
        .limit(limit),
      training
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", session.user.id)
        .is("read_at", null),
    ]);

    const failure = listResult.error ?? unreadResult.error;
    if (failure) return { items: [], unreadCount: 0, error: toUserMessage(failure) };

    return {
      items: listResult.data ?? [],
      unreadCount: unreadResult.count ?? 0,
    };
  } catch (error) {
    // 缺少 Supabase 环境变量等初始化错误：降级为空通知，不阻塞页面。
    return { items: [], unreadCount: 0, error: toUserMessage(error) };
  }
}
