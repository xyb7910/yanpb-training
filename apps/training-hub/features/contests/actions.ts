"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isOrgManager } from "@yanpb/auth-helpers";
import type { Assignment, Json } from "@yanpb/database-types";
import { parseForm, zodFieldErrors } from "@yanpb/shared-validation";
import { actionError, actionSuccess, type ActionState } from "@/lib/action-result";
import { getMyMemberships, requireUser } from "@/lib/auth/session";
import { isPostgrestError, logServerError, toUserMessage } from "@/lib/errors";
import { createServerClient, createTrainingClient } from "@/lib/supabase/server";
import { buildContestPayload, contestFormSchema } from "./payload";
import { loadContestSourceSnapshot } from "./queries";

type TrainingClient = Awaited<ReturnType<typeof createTrainingClient>>;

/**
 * RPC 的 RAISE EXCEPTION 携带中文业务错误（如「成绩已确认，不能重复确认」）。
 * `lib/errors.toUserMessage` 只对 P0001/PGRST 透出 message，这里补上 22023（data exception）。
 */
function describeRpcError(error: unknown): string {
  if (isPostgrestError(error) && error.code === "22023" && error.message) return error.message;
  return toUserMessage(error);
}

/**
 * 创建并发布一场模拟赛。
 *
 * 事务边界：
 * 1. `training.create_assignment(p_payload)`：targets → recipients 去重 → sections/items 快照 → progress 初始化；
 * 2. 若 RPC 未创建 `contest_configs`（DB 契约差异），由本 action 用返回的 assignment id 补插；
 * 3. `training.publish_assignment(p_assignment_id)`：发布后学生端可见、倒计时开始。
 *
 * 前端只做：Zod 校验 + 机构/角色二次校验 + 来源版本/班级归属校验，RLS/RPC 仍是最终裁决。
 */
export async function createContestAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  await requireUser();

  const parsed = parseForm(formData, contestFormSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const form = parsed.data;

  // 二次权限校验：必须是目标机构的管理层（owner/admin/coach）。
  const memberships = await getMyMemberships();
  const membership = memberships.find((item) => item.orgId === form.org_id);
  if (!membership || !isOrgManager(membership.role)) {
    return actionError("没有权限在该机构创建模拟赛");
  }

  // 参赛班级必须属于当前机构。
  if (form.class_ids.length > 0) {
    const publicClient = await createServerClient();
    const { data: classes, error: classesError } = await publicClient
      .from("classes")
      .select("id")
      .eq("org_id", form.org_id)
      .in("id", form.class_ids);
    if (classesError) return actionError(toUserMessage(classesError));
    if ((classes ?? []).length !== form.class_ids.length) {
      return actionError("部分参赛班级不存在或不属于当前机构，请刷新后重选", {
        class_ids: ["部分参赛班级不存在或不属于当前机构，请刷新后重选"],
      });
    }
  }

  // 来源题单版本 → sections/items 快照（模拟赛必须基于已发布版本）。
  const snapshot = await loadContestSourceSnapshot(form.org_id, form.source_version_id);
  if ("error" in snapshot) {
    return actionError(snapshot.error, { source_version_id: [snapshot.error] });
  }

  let payload;
  try {
    payload = buildContestPayload(form, snapshot.data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return actionError("比赛数据校验未通过，请检查表单", zodFieldErrors(error));
    }
    logServerError("contests.create.payload", error);
    return actionError(toUserMessage(error));
  }

  const training = await createTrainingClient();
  const { data: assignmentId, error: createError } = await training.rpc("create_assignment", {
    // payload 已通过 schema 校验，结构等价于 Json。
    p_payload: payload as unknown as Json,
  });

  if (createError) {
    logServerError("contests.create", createError);
    return actionError(describeRpcError(createError));
  }
  if (!assignmentId) {
    return actionError("比赛创建失败：数据库未返回任务 ID");
  }

  revalidatePath("/coach/contests");

  // DB 契约差异兜底：RPC 未写 contest_configs 时，用返回的 assignment id 补插。
  const configResult = await ensureContestConfig(training, assignmentId, payload);
  if (configResult.error) {
    logServerError("contests.create.config", configResult.error);
    revalidatePath(`/coach/contests/${assignmentId}`);
    redirect(`/coach/contests/${assignmentId}?config=failed`);
  }

  const { error: publishError } = await training.rpc("publish_assignment", {
    p_assignment_id: assignmentId,
  });
  revalidatePath(`/coach/contests/${assignmentId}`);
  if (publishError) {
    logServerError("contests.publish-after-create", publishError);
    // 比赛已成为草稿：跳转详情页并提示手动发布，避免用户重复创建。
    redirect(`/coach/contests/${assignmentId}?publish=failed`);
  }

  redirect(`/coach/contests/${assignmentId}`);
}

/** 确保 `contest_configs` 存在（1:1 assignment）；已存在时不做任何写入。 */
async function ensureContestConfig(
  training: TrainingClient,
  assignmentId: string,
  payload: ReturnType<typeof buildContestPayload>,
): Promise<{ created: boolean; error: unknown | null }> {
  const { data: existing, error: readError } = await training
    .from("contest_configs")
    .select("id")
    .eq("assignment_id", assignmentId)
    .maybeSingle();
  if (readError) return { created: false, error: readError };
  if (existing) return { created: false, error: null };

  const { error: insertError } = await training.from("contest_configs").insert({
    assignment_id: assignmentId,
    duration_seconds: payload.contest.duration_seconds,
    scoring_mode: payload.contest.scoring_mode,
    penalty_seconds: payload.contest.penalty_seconds,
    scoreboard_visibility: payload.contest.scoreboard_visibility,
    freeze_seconds: payload.contest.freeze_seconds,
    rules_md: payload.contest.rules_md ?? null,
  });

  return { created: true, error: insertError ?? null };
}

/* -------------------------------------------------------------------------- */
/* 工作台操作                                                                  */
/* -------------------------------------------------------------------------- */

const contestActionSchema = z.object({
  assignment_id: z.string().uuid("比赛 ID 无效"),
});

const freezeContestSchema = contestActionSchema.extend({
  frozen: z.enum(["true", "false"], { message: "冻结参数无效" }),
});

type ManagedContest = { assignment: Assignment; training: TrainingClient };

/** 读取比赛并二次校验「本机构 + 教练及以上」，失败返回中文错误。 */
async function requireManageableContest(
  assignmentId: string,
): Promise<{ data: ManagedContest } | { error: string }> {
  const training = await createTrainingClient();
  const { data: assignment, error } = await training
    .from("assignments")
    .select("*")
    .eq("id", assignmentId)
    .maybeSingle();

  if (error) return { error: toUserMessage(error) };
  if (!assignment || assignment.assignment_type !== "contest") {
    return { error: "比赛不存在，或你没有权限操作该比赛" };
  }

  const memberships = await getMyMemberships();
  const membership = memberships.find((item) => item.orgId === assignment.org_id);
  if (!membership || !isOrgManager(membership.role)) {
    return { error: "没有权限执行该操作" };
  }

  return { data: { assignment, training } };
}

/**
 * 确认比赛成绩：`training.confirm_contest_score(p_assignment_id)`。
 * 聚合成绩事件 → 写 `score_confirmed_at` → 审计；已确认不可重复确认。
 */
export async function confirmContestScoreAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  await requireUser();

  const parsed = parseForm(formData, contestActionSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const access = await requireManageableContest(parsed.data.assignment_id);
  if ("error" in access) return actionError(access.error);

  const { training, assignment } = access.data;

  const { data: config, error: configError } = await training
    .from("contest_configs")
    .select("score_confirmed_at")
    .eq("assignment_id", assignment.id)
    .maybeSingle();
  if (configError) return actionError(toUserMessage(configError));
  if (!config) return actionError("比赛配置缺失，请先重新创建比赛配置后再确认成绩");
  if (config.score_confirmed_at) return actionError("成绩已确认，不能重复确认");

  const { error: confirmError } = await training.rpc("confirm_contest_score", {
    p_assignment_id: assignment.id,
  });
  if (confirmError) {
    logServerError("contests.confirm-score", confirmError);
    return actionError(describeRpcError(confirmError));
  }

  revalidatePath(`/coach/contests/${assignment.id}`);
  revalidatePath("/coach/contests");
  return actionSuccess("成绩已确认，最终榜单已生效");
}

/**
 * 冻结 / 解冻榜单：`training.freeze_contest(p_assignment_id, p_frozen)`。
 * 冻结后学生端榜单停止变化（追加 `freeze` 事件），解冻恢复。
 */
export async function freezeContestAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  await requireUser();

  const parsed = parseForm(formData, freezeContestSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const access = await requireManageableContest(parsed.data.assignment_id);
  if ("error" in access) return actionError(access.error);

  const { training, assignment } = access.data;
  const frozen = parsed.data.frozen === "true";

  const { error: freezeError } = await training.rpc("freeze_contest", {
    p_assignment_id: assignment.id,
    p_frozen: frozen,
  });
  if (freezeError) {
    logServerError("contests.freeze", freezeError);
    return actionError(describeRpcError(freezeError));
  }

  revalidatePath(`/coach/contests/${assignment.id}`);
  revalidatePath("/coach/contests");
  return actionSuccess(frozen ? "榜单已冻结，暂定榜单暂停更新" : "榜单已解冻，恢复实时更新");
}

/**
 * 手动发布比赛（创建后自动发布失败时的补救入口）。
 * 发布前确保 contest_configs 存在，避免学生端看到无配置的比赛。
 */
export async function publishContestAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  await requireUser();

  const parsed = parseForm(formData, contestActionSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const access = await requireManageableContest(parsed.data.assignment_id);
  if ("error" in access) return actionError(access.error);

  const { training, assignment } = access.data;
  if (assignment.status !== "draft") return actionError("只有草稿状态的比赛可以发布");

  const { data: config, error: configError } = await training
    .from("contest_configs")
    .select("id")
    .eq("assignment_id", assignment.id)
    .maybeSingle();
  if (configError) return actionError(toUserMessage(configError));
  if (!config) return actionError("比赛配置缺失，无法发布；请重新创建比赛");

  const { error: publishError } = await training.rpc("publish_assignment", {
    p_assignment_id: assignment.id,
  });
  if (publishError) {
    logServerError("contests.publish", publishError);
    return actionError(describeRpcError(publishError));
  }

  revalidatePath(`/coach/contests/${assignment.id}`);
  revalidatePath("/coach/contests");
  return actionSuccess("比赛已发布，学生端可见");
}
