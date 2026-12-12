"use server";

import { revalidatePath } from "next/cache";
import { parseForm, reviewInputSchema } from "@yanpb/shared-validation";
import { actionError, actionSuccess, type ActionState } from "@/lib/action-result";
import { getMyMemberships, requireUser } from "@/lib/auth/session";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createTrainingClient } from "@/lib/supabase/server";
import { isReviewerRole } from "@/features/assignments/org-context";

/**
 * 审核学生提交（通过 AC / 部分通过 / 驳回 + 分数 + 备注）。
 * 事务边界在 DB RPC `training.review_submission(p_submission_id, p_decision, p_score, p_comment)`：
 * 追加 coach_reviews → 更新提交状态/当前审核指针 → 重算 student_task_progress → 审计。
 * 服务端二次校验审核权限（isOrgManager / assistant），最终由 RPC 内 RLS 判定授权班级。
 */
export async function reviewSubmissionAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireUser();

  // 空字符串的 score/comment 不提交给 Zod：z.coerce.number("") 会变成 0。
  const cleaned = new FormData();
  for (const [key, value] of formData.entries()) {
    if ((key === "score" || key === "comment") && typeof value === "string" && value.trim() === "")
      continue;
    cleaned.append(key, value);
  }

  const parsed = parseForm(cleaned, reviewInputSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const memberships = await getMyMemberships();
  const canReview = memberships.some((membership) => isReviewerRole(membership.role));
  if (!canReview) return actionError("没有权限执行该操作");

  const { submissionId, decision, score, comment } = parsed.data;

  const training = await createTrainingClient();
  const { data: reviewId, error } = await training.rpc("review_submission", {
    p_submission_id: submissionId,
    p_decision: decision,
    p_score: score ?? null,
    p_comment: comment ?? null,
  });

  if (error) {
    logServerError("submissions.review", error);
    return actionError(toUserMessage(error));
  }
  if (!reviewId) return actionError("审核失败：数据库未返回审核记录 ID");

  revalidatePath("/coach/submissions");
  revalidatePath("/coach/dashboard");
  revalidatePath("/coach/analytics");
  const assignmentId = formData.get("assignment_id");
  if (typeof assignmentId === "string" && assignmentId) {
    revalidatePath(`/coach/assignments/${assignmentId}`);
  }
  revalidatePath("/coach/assignments");

  return actionSuccess("审核已提交，训练进度已更新");
}
