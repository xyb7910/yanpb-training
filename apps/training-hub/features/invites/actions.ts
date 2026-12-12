"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assignableClassRoles, assignableOrgRoles, isOrgManager } from "@yanpb/auth-helpers";
import { createInviteSchema, parseForm } from "@yanpb/shared-validation";
import { actionError, actionSuccess, formValue, type ActionState } from "@/lib/action-result";
import { getActiveOrgContext } from "@/lib/auth/session";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createServerClient } from "@/lib/supabase/server";
import type { InviteFormState } from "./types";

const revokeInviteSchema = z.object({
  inviteId: z.string().uuid("邀请不存在"),
});

/**
 * Creates an invite through the RPC. The plaintext code is returned exactly once;
 * the database only stores its SHA-256 hash plus a 4-character hint.
 */
export async function createInviteAction(
  _prevState: InviteFormState,
  formData: FormData,
): Promise<InviteFormState> {
  const orgSlug = formValue(formData, "orgSlug");
  if (!orgSlug) return { status: "error", message: "缺少机构标识，请刷新页面后重试" };

  // Empty optional inputs are submitted as "": drop them so Zod defaults
  // (1 use / 7 days) and the "请选择班级" refinement apply with Chinese messages.
  for (const key of ["classId", "maxUses", "expiresInDays"]) {
    if (!formValue(formData, key)) formData.delete(key);
  }

  const parsed = parseForm(formData, createInviteSchema);
  if (!parsed.success) {
    return { status: "error", message: parsed.message, fieldErrors: parsed.fieldErrors };
  }

  const ctx = await getActiveOrgContext(orgSlug);
  if (!isOrgManager(ctx.role)) return { status: "error", message: "没有权限创建邀请码" };
  if (parsed.data.orgId !== ctx.org.id) {
    return { status: "error", message: "机构信息不匹配，请刷新页面后重试" };
  }

  const role = parsed.data.role;
  const allowedRoles: string[] =
    parsed.data.scope === "org"
      ? (assignableOrgRoles(ctx.role) as string[])
      : (assignableClassRoles(ctx.role) as string[]);

  if (role === "owner") {
    return { status: "error", message: "邀请码不能直接授予机构所有者" };
  }
  if (!allowedRoles.includes(role)) {
    return { status: "error", message: "当前角色无权邀请为该角色" };
  }

  const supabase = await createServerClient();

  let classId: string | null = null;
  let classLabel: string | null = null;
  if (parsed.data.scope === "class") {
    classId = parsed.data.classId ?? null;
    if (!classId) return { status: "error", message: "请选择要邀请加入的班级" };

    const { data: classRow, error: classError } = await supabase
      .from("classes")
      .select("*")
      .eq("id", classId)
      .eq("org_id", ctx.org.id)
      .maybeSingle();

    if (classError) {
      logServerError("invites.create.class", classError);
      return { status: "error", message: toUserMessage(classError) };
    }
    if (!classRow) return { status: "error", message: "班级不存在或不属于当前机构" };
    classLabel = `${classRow.name}（${classRow.code}）`;
  }

  const expiresAt = new Date(Date.now() + parsed.data.expiresInDays * 86_400_000).toISOString();

  const { data: code, error } = await supabase.rpc("create_invite", {
    p_org_id: ctx.org.id,
    p_scope: parsed.data.scope,
    p_class_id: classId,
    p_role: role,
    p_max_uses: parsed.data.maxUses,
    p_expires_at: expiresAt,
  });

  if (error) {
    logServerError("invites.create", error);
    return { status: "error", message: toUserMessage(error) };
  }
  if (!code) {
    return { status: "error", message: "邀请码生成失败，请稍后重试" };
  }

  revalidatePath(`/org/${ctx.org.slug}/invites`);
  return {
    status: "success",
    code,
    message: "邀请码已生成，请立即复制保存",
    scope: parsed.data.scope,
    role,
    expiresAt,
    maxUses: parsed.data.maxUses,
    classLabel,
  };
}

/** Revokes an invite by setting `revoked_at` (RLS limits this to managers). */
export async function revokeInviteAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const orgSlug = formValue(formData, "orgSlug");
  if (!orgSlug) return actionError("缺少机构标识，请刷新页面后重试");

  const parsed = parseForm(formData, revokeInviteSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const ctx = await getActiveOrgContext(orgSlug);
  if (!isOrgManager(ctx.role)) return actionError("没有权限撤销邀请码");

  const supabase = await createServerClient();
  const { error } = await supabase
    .from("invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", parsed.data.inviteId)
    .eq("org_id", ctx.org.id);

  if (error) {
    logServerError("invites.revoke", error);
    return actionError(toUserMessage(error));
  }

  revalidatePath(`/org/${ctx.org.slug}/invites`);
  return actionSuccess("邀请码已撤销");
}
