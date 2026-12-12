"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseForm } from "@yanpb/shared-validation";
import { actionError, actionSuccess, type ActionState } from "@/lib/action-result";
import { requireUser } from "@/lib/auth/session";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createTrainingClient } from "@/lib/supabase/server";

const markReadSchema = z.object({
  notification_id: z.string().uuid("通知 ID 无效"),
});

/**
 * 标记单条通知为已读。
 * RPC：`training.mark_notification_read(p_notification_id)`（RLS 保证只能操作自己的通知）。
 * 通知入口当前挂在 /coach/submissions 页面顶部；后续 coach/layout.tsx 稳定后可直接复用
 * `NotificationBell` + `getNotifications()`，无需改动本 action。
 */
export async function markNotificationReadAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireUser();

  const parsed = parseForm(formData, markReadSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const training = await createTrainingClient();
  const { error } = await training.rpc("mark_notification_read", {
    p_notification_id: parsed.data.notification_id,
  });

  if (error) {
    logServerError("notifications.mark-read", error);
    return actionError(toUserMessage(error));
  }

  revalidatePath("/coach/submissions");
  revalidatePath("/coach/assignments");
  return actionSuccess("已标记为已读");
}
