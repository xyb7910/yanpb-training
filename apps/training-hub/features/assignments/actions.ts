"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isOrgManager } from "@yanpb/auth-helpers";
import type { Json } from "@yanpb/database-types";
import { parseForm, zodFieldErrors } from "@yanpb/shared-validation";
import { actionError, actionSuccess, type ActionState } from "@/lib/action-result";
import { getMyMemberships, requireUser } from "@/lib/auth/session";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createServerClient, createTrainingClient } from "@/lib/supabase/server";
import {
  assignmentFormSchema,
  buildCreateAssignmentPayload,
  type CreateAssignmentPayload,
} from "./payload";
import { loadSourceVersionRef } from "./queries";

/**
 * 创建训练任务（服务端表单）。
 * 事务边界在 DB RPC `training.create_assignment(p_payload jsonb)`：
 * targets → recipients 去重 → sources → sections/items 快照 → progress 初始化。
 * 前端只做：Zod 校验 + 机构/角色二次校验 + 目标归属校验。
 */
export async function createAssignmentAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireUser();

  const parsed = parseForm(formData, assignmentFormSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const form = parsed.data;

  // 二次权限校验：必须是目标机构的管理层（owner/admin/coach），RLS 仍为最终裁决。
  const memberships = await getMyMemberships();
  const membership = memberships.find((item) => item.orgId === form.org_id);
  if (!membership || !isOrgManager(membership.role)) {
    return actionError("没有权限在该机构创建训练任务");
  }

  const publicClient = await createServerClient();
  const fieldErrors: Record<string, string[]> = {};

  // 目标班级必须属于当前机构。
  if (form.class_ids.length > 0) {
    const { data: classes, error: classesError } = await publicClient
      .from("classes")
      .select("id")
      .eq("org_id", form.org_id)
      .in("id", form.class_ids);
    if (classesError) return actionError(toUserMessage(classesError));
    if ((classes ?? []).length !== form.class_ids.length) {
      fieldErrors.class_ids = ["部分班级不存在或不属于当前机构，请刷新后重选"];
    }
  }

  // 指定学生必须是当前机构的 active 学生。
  if (form.student_ids.length > 0) {
    const { data: orgStudents, error: studentsError } = await publicClient
      .from("organization_members")
      .select("user_id")
      .eq("org_id", form.org_id)
      .eq("role", "student")
      .eq("status", "active")
      .in("user_id", form.student_ids);
    if (studentsError) return actionError(toUserMessage(studentsError));
    if ((orgStudents ?? []).length !== form.student_ids.length) {
      fieldErrors.student_ids = ["部分学生不是当前机构的在册学生，请刷新后重选"];
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return actionError(Object.values(fieldErrors)[0]?.[0] ?? "目标校验未通过", fieldErrors);
  }

  // 来源题单版本：校验属于当前机构且已发布；sections/items 由 RPC 从该版本复制快照。
  const source = await loadSourceVersionRef(form.org_id, form.source_version_id);
  if ("error" in source) {
    return actionError(source.error, { source_version_id: [source.error] });
  }

  let payload: CreateAssignmentPayload;
  try {
    payload = buildCreateAssignmentPayload(form, source.data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return actionError("任务数据校验未通过，请检查表单", zodFieldErrors(error));
    }
    logServerError("assignments.create.payload", error);
    return actionError(toUserMessage(error));
  }

  const training = await createTrainingClient();
  const { data: assignmentId, error: createError } = await training.rpc("create_assignment", {
    // payload 已通过 schema 校验，结构等价于 Json。
    p_payload: payload as unknown as Json,
  });

  if (createError) {
    logServerError("assignments.create", createError);
    return actionError(toUserMessage(createError));
  }
  if (!assignmentId) {
    return actionError("任务创建失败：数据库未返回任务 ID");
  }

  revalidatePath("/coach/assignments");

  if (form.submit_mode === "publish") {
    const { error: publishError } = await training.rpc("publish_assignment", {
      p_assignment_id: assignmentId,
    });
    if (publishError) {
      logServerError("assignments.publish-after-create", publishError);
      revalidatePath(`/coach/assignments/${assignmentId}`);
      // 任务已成为草稿：跳转到详情页并提示手动发布，避免用户重复创建。
      redirect(`/coach/assignments/${assignmentId}?publish=failed`);
    }
  }

  redirect(`/coach/assignments/${assignmentId}`);
}

const assignmentStatusSchema = z.object({
  assignment_id: z.string().uuid("任务 ID 无效"),
  intent: z.enum(["publish", "close"]),
});

/**
 * 任务状态流转：发布 / 结束（DB RPC `publish_assignment` / `close_assignment`）。
 * 归档走独立 action `archiveAssignmentAction`（RPC `archive_assignment`）。
 */
export async function updateAssignmentStatusAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireUser();

  const parsed = parseForm(formData, assignmentStatusSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const { assignment_id: assignmentId, intent } = parsed.data;

  const training = await createTrainingClient();
  const { data: assignment, error } = await training
    .from("assignments")
    .select("id, org_id, status")
    .eq("id", assignmentId)
    .maybeSingle();

  if (error) return actionError(toUserMessage(error));
  if (!assignment) return actionError("任务不存在，或你没有权限操作该任务");

  const memberships = await getMyMemberships();
  const membership = memberships.find((item) => item.orgId === assignment.org_id);
  if (!membership || !isOrgManager(membership.role)) {
    return actionError("没有权限执行该操作");
  }

  try {
    if (intent === "publish") {
      if (assignment.status !== "draft") return actionError("只有草稿状态的任务可以发布");
      const { error: publishError } = await training.rpc("publish_assignment", {
        p_assignment_id: assignmentId,
      });
      if (publishError) throw publishError;
    } else {
      if (assignment.status !== "published") return actionError("只有已发布的任务可以结束");
      const { error: closeError } = await training.rpc("close_assignment", {
        p_assignment_id: assignmentId,
      });
      if (closeError) throw closeError;
    }
  } catch (statusError) {
    logServerError(`assignments.status.${intent}`, statusError);
    return actionError(toUserMessage(statusError));
  }

  revalidatePath(`/coach/assignments/${assignmentId}`);
  revalidatePath("/coach/assignments");
  revalidatePath("/coach/submissions");

  return actionSuccess(
    intent === "publish" ? "任务已发布，接收学生现在可以开始训练" : "任务已结束",
  );
}

const archiveAssignmentSchema = z.object({
  assignment_id: z.string().uuid("任务 ID 无效"),
});

/**
 * 归档任务（DB RPC `training.archive_assignment(p_assignment_id)`，迁移 0210）。
 * - SECURITY DEFINER 内校验 `can_manage_assignment`；本 action 再做 isOrgManager 二次校验；
 * - 仅 draft/closed 可归档；published 需先 close；已归档幂等；
 * - 不直接 UPDATE assignments.status（列级授权未包含 status）。
 */
export async function archiveAssignmentAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireUser();

  const parsed = parseForm(formData, archiveAssignmentSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const { assignment_id: assignmentId } = parsed.data;

  const training = await createTrainingClient();
  const { data: assignment, error } = await training
    .from("assignments")
    .select("id, org_id, status")
    .eq("id", assignmentId)
    .maybeSingle();

  if (error) return actionError(toUserMessage(error));
  if (!assignment) return actionError("任务不存在，或你没有权限操作该任务");

  // 服务端二次权限校验：任务所属机构的管理层（owner/admin/coach）。
  const memberships = await getMyMemberships();
  const membership = memberships.find((item) => item.orgId === assignment.org_id);
  if (!membership || !isOrgManager(membership.role)) {
    return actionError("没有权限执行该操作");
  }

  if (assignment.status === "archived") {
    revalidatePath(`/coach/assignments/${assignmentId}`);
    revalidatePath("/coach/assignments");
    return actionSuccess("任务已经是归档状态");
  }
  if (assignment.status === "published") {
    return actionError("已发布任务需先「结束任务」，再归档");
  }

  const { error: archiveError } = await training.rpc("archive_assignment", {
    p_assignment_id: assignmentId,
  });
  if (archiveError) {
    logServerError("assignments.archive", archiveError);
    return actionError(toUserMessage(archiveError));
  }

  revalidatePath(`/coach/assignments/${assignmentId}`);
  revalidatePath("/coach/assignments");
  revalidatePath("/coach/submissions");

  return actionSuccess("任务已归档");
}
