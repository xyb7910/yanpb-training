"use server";

/**
 * 学生端写操作（Server Action）。
 *
 * 规则（AGENTS.md §4）：
 * - 一律 `requireUser()` → Zod 解析 FormData → 中文错误提示。
 * - 提交登记走数据库 RPC `training.register_submission`（权限、任务开放期、OJ 域名白名单、去重全部由数据库裁决）。
 * - 学生端绝不修改 `student_submissions.status` / 验证结果（无对应 Update，RPC 也不允许）。
 */

import { shanghaiDateTimeToIso } from "@/features/contests/datetime";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { submissionInputSchema, updateProfileSchema, parseForm } from "@yanpb/shared-validation";
import { createServerClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/session";
import { actionError, actionSuccess, formValue, type ActionState } from "@/lib/action-result";
import { isPostgrestError, logServerError, toUserMessage } from "@/lib/errors";
import { isUuid } from "./utils";

const CHINESE_PATTERN = /[\u4e00-\u9fff]/;

/**
 * RPC 内部 `raise exception ... using errcode` 抛出的中文业务提示需要原样展示；
 * 其余（RLS 拒绝、约束冲突、网络错误）统一走 `toUserMessage` 映射。
 */
function toActionMessage(error: unknown): string {
  if (isPostgrestError(error) && CHINESE_PATTERN.test(error.message)) return error.message;
  return toUserMessage(error);
}

function toIsoOrNull(value: string | undefined): { iso: string | null; invalid: boolean } {
  if (!value || value.trim().length === 0) return { iso: null, invalid: false };
  const iso = shanghaiDateTimeToIso(value);
  return { iso, invalid: !iso };
}

/* ------------------------------ 登记提交 ------------------------------- */

export async function registerSubmissionAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireUser();

  const parsed = parseForm(formData, submissionInputSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const input = parsed.data;
  const submittedAt = toIsoOrNull(input.submittedAt);
  if (submittedAt.invalid) {
    return actionError("提交时间格式不正确", { submittedAt: ["提交时间格式不正确"] });
  }

  const supabase = await createServerClient();
  const { error } = await supabase.schema("training").rpc("register_submission", {
    p_assignment_id: input.assignmentId,
    p_item_id: input.itemId,
    p_url: input.url,
    p_external_id: input.externalId && input.externalId.length > 0 ? input.externalId : null,
    p_result: input.result,
    p_submitted_at: submittedAt.iso,
  });

  if (error) {
    logServerError("student.registerSubmission", error);
    return actionError(toActionMessage(error));
  }

  revalidatePath(`/student/tasks/${input.assignmentId}`);
  revalidatePath("/student/tasks");
  revalidatePath("/student/submissions");
  revalidatePath("/student/home");
  revalidatePath("/student/history");
  revalidatePath("/student/calendar");

  return actionSuccess("提交已登记，等待教练审核。同一链接不可重复登记。");
}

/* ------------------------------ 个人资料 ------------------------------- */

const profileFormSchema = updateProfileSchema
  .extend({
    avatarUrl: z.string().trim().max(500).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.avatarUrl && value.avatarUrl.length > 0) {
      try {
        const url = new URL(value.avatarUrl);
        if (url.protocol !== "https:" && url.protocol !== "http:")
          throw new Error("unsupported protocol");
      } catch {
        ctx.addIssue({
          code: "custom",
          path: ["avatarUrl"],
          message: "头像链接必须是合法的 http(s) 地址",
        });
      }
    }
    if (value.timezone && value.timezone.length > 0) {
      try {
        new Intl.DateTimeFormat("zh-CN", { timeZone: value.timezone });
      } catch {
        ctx.addIssue({
          code: "custom",
          path: ["timezone"],
          message: "时区标识不正确，请使用 IANA 时区（例如 Asia/Shanghai）",
        });
      }
    }
  });

export async function updateProfileAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { user } = await requireUser();

  const parsed = parseForm(formData, profileFormSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);
  const input = parsed.data;

  const supabase = await createServerClient();
  const { data: updated, error } = await supabase
    .from("profiles")
    .update({
      display_name: input.displayName,
      real_name: input.realName && input.realName.length > 0 ? input.realName : null,
      bio: input.bio && input.bio.length > 0 ? input.bio : null,
      timezone: input.timezone && input.timezone.length > 0 ? input.timezone : "Asia/Shanghai",
      avatar_url: input.avatarUrl && input.avatarUrl.length > 0 ? input.avatarUrl : null,
    })
    .eq("id", user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    logServerError("student.updateProfile", error);
    return actionError(toActionMessage(error));
  }
  if (!updated) return actionError("没有权限修改该资料，请重新登录后再试。");

  revalidatePath("/student/profile");
  revalidatePath("/student", "layout");
  return actionSuccess("个人资料已保存。");
}

/* -------------------------------- 通知已读 -------------------------------- */

export async function markNotificationReadAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireUser();
  const notificationId = formValue(formData, "notificationId");
  if (!isUuid(notificationId)) return actionError("通知标识无效，请刷新页面后重试。");

  const supabase = await createServerClient();
  const { error } = await supabase.schema("training").rpc("mark_notification_read", {
    p_notification_id: notificationId,
  });
  if (error) {
    logServerError("student.markNotificationRead", error);
    return actionError(toActionMessage(error));
  }

  revalidatePath("/student/notifications");
  revalidatePath("/student", "layout");
  return actionSuccess("已标记为已读。");
}
