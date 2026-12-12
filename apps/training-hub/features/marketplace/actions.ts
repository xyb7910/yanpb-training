"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parseForm } from "@yanpb/shared-validation";
import { actionError, actionSuccess, type ActionState } from "@/lib/action-result";
import { rememberOrg } from "@/lib/auth/preference";
import { getSession } from "@/lib/auth/session";
import { hasSupabaseEnv } from "@/lib/env";
import { toUserMessage } from "@/lib/errors";
import { createServerClient } from "@/lib/supabase/server";

const NOT_CONFIGURED = "平台尚未配置 Supabase 连接，暂时无法执行该操作。";

const uuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "题单标识无效");

const favoriteFormSchema = z.object({
  trainingSetId: uuidSchema,
  intent: z.enum(["add", "remove"]),
});

const copyFormSchema = z.object({ publicationId: uuidSchema });

/**
 * 收藏 / 取消收藏公开题单。
 * 写入 training.training_set_favorites（PK: user_id + training_set_id），RLS 只允许本人行。
 */
export async function toggleFavoriteAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!hasSupabaseEnv()) return actionError(NOT_CONFIGURED);

  const parsed = parseForm(formData, favoriteFormSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const session = await getSession();
  if (!session) return actionError("请先登录后再收藏题单。");

  const training = (await createServerClient()).schema("training");

  if (parsed.data.intent === "remove") {
    const { error } = await training
      .from("training_set_favorites")
      .delete()
      .eq("user_id", session.user.id)
      .eq("training_set_id", parsed.data.trainingSetId);
    if (error) return actionError(toUserMessage(error));
    return actionSuccess("已取消收藏");
  }

  const { error } = await training
    .from("training_set_favorites")
    .insert({ user_id: session.user.id, training_set_id: parsed.data.trainingSetId });

  if (error) {
    // 重复收藏是幂等操作，不当作错误展示。
    if (error.code === "23505") return actionSuccess("该题单已在收藏中");
    return actionError(toUserMessage(error));
  }

  return actionSuccess("已加入收藏");
}

/**
 * 把审核通过的公开题单复制到当前用户所属机构。
 * 事务与目标机构判定由数据库 RPC training.copy_public_training_set 完成；
 * 成功后定位实际副本并进入编辑器（副本为独立草稿，保留来源与许可）。
 */
export async function copyPublicSetAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!hasSupabaseEnv()) return actionError(NOT_CONFIGURED);

  const parsed = parseForm(formData, copyFormSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const session = await getSession();
  if (!session) return actionError("请先登录后再复制公开题单。");

  const training = (await createServerClient()).schema("training");
  const { data: copyId, error } = await training.rpc("copy_public_training_set", {
    p_publication_id: parsed.data.publicationId,
  });

  if (error) return actionError(toUserMessage(error));

  revalidatePath("/coach/training-sets");
  revalidatePath("/marketplace");
  if (copyId) {
    const { data: copy } = await training
      .from("training_sets")
      .select("org_id")
      .eq("id", copyId)
      .eq("owner_id", session.user.id)
      .maybeSingle();
    if (copy) {
      await rememberOrg(session.user.id, copy.org_id);
      redirect(`/coach/training-sets/${copyId}`);
    }
  }
  redirect("/coach/training-sets");
}
