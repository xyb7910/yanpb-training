"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assignableOrgRoles, isOrgAdmin } from "@yanpb/auth-helpers";
import { changeMemberRoleSchema, parseForm } from "@yanpb/shared-validation";
import { actionError, actionSuccess, formValue, type ActionState } from "@/lib/action-result";
import { getActiveOrgContext, requireUser } from "@/lib/auth/session";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createServerClient } from "@/lib/supabase/server";

const removeMemberSchema = z.object({
  orgId: z.string().uuid(),
  userId: z.string().uuid("请选择要移除的成员"),
});

/** Changes a member's organization role via the audited RPC. */
export async function changeMemberRoleAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const orgSlug = formValue(formData, "orgSlug");
  if (!orgSlug) return actionError("缺少机构标识，请刷新页面后重试");

  const parsed = parseForm(formData, changeMemberRoleSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const session = await requireUser();
  const ctx = await getActiveOrgContext(orgSlug);

  if (!isOrgAdmin(ctx.role)) return actionError("没有权限调整成员角色");
  if (parsed.data.orgId !== ctx.org.id) return actionError("机构信息不匹配，请刷新页面后重试");
  if (parsed.data.userId === session.user.id) return actionError("不能修改自己的机构角色");
  if (parsed.data.role === "owner") {
    return actionError("授予机构所有者请使用「转移所有权」功能");
  }

  const allowedRoles = assignableOrgRoles(ctx.role);
  if (!allowedRoles.includes(parsed.data.role)) {
    return actionError("当前角色无权授予该机构角色");
  }

  const supabase = await createServerClient();
  const { data: target, error: targetError } = await supabase
    .from("organization_members")
    .select("*")
    .eq("org_id", ctx.org.id)
    .eq("user_id", parsed.data.userId)
    .eq("status", "active")
    .maybeSingle();

  if (targetError) {
    logServerError("members.changeRole.target", targetError);
    return actionError(toUserMessage(targetError));
  }
  if (!target) return actionError("该成员不存在或已被移除");
  if (target.role === "owner") return actionError("不能调整机构所有者的角色");
  if (target.role === "admin" && ctx.role !== "owner") {
    return actionError("只有机构所有者可以调整管理员的角色");
  }
  if (target.role === parsed.data.role) return actionSuccess("角色未发生变化");

  const { error } = await supabase.rpc("change_member_role", {
    p_org_id: ctx.org.id,
    p_user_id: parsed.data.userId,
    p_role: parsed.data.role,
  });

  if (error) {
    logServerError("members.changeRole", error);
    return actionError(toUserMessage(error));
  }

  revalidatePath(`/org/${ctx.org.slug}`, "layout");
  return actionSuccess("成员角色已更新");
}

/** Removes a member from the organization via the audited RPC. */
export async function removeMemberAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const orgSlug = formValue(formData, "orgSlug");
  if (!orgSlug) return actionError("缺少机构标识，请刷新页面后重试");

  const parsed = parseForm(formData, removeMemberSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const session = await requireUser();
  const ctx = await getActiveOrgContext(orgSlug);

  if (!isOrgAdmin(ctx.role)) return actionError("没有权限移除成员");
  if (parsed.data.orgId !== ctx.org.id) return actionError("机构信息不匹配，请刷新页面后重试");
  if (parsed.data.userId === session.user.id) return actionError("不能移除自己");

  const supabase = await createServerClient();
  const { data: target, error: targetError } = await supabase
    .from("organization_members")
    .select("*")
    .eq("org_id", ctx.org.id)
    .eq("user_id", parsed.data.userId)
    .eq("status", "active")
    .maybeSingle();

  if (targetError) {
    logServerError("members.remove.target", targetError);
    return actionError(toUserMessage(targetError));
  }
  if (!target) return actionError("该成员不存在或已被移除");
  if (target.role === "owner") return actionError("不能移除机构所有者，请先转移所有权");
  if (target.role === "admin" && ctx.role !== "owner") {
    return actionError("只有机构所有者可以移除管理员");
  }

  const { error } = await supabase.rpc("remove_member", {
    p_org_id: ctx.org.id,
    p_user_id: parsed.data.userId,
  });

  if (error) {
    logServerError("members.remove", error);
    return actionError(toUserMessage(error));
  }

  revalidatePath(`/org/${ctx.org.slug}`, "layout");
  return actionSuccess("成员已移出机构");
}
