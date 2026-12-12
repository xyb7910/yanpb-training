"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canManageClass, hasOrgRole, isOrgManager, ORG_MANAGER_ROLES } from "@yanpb/auth-helpers";
import type { ClassRow } from "@yanpb/database-types";
import { addClassMemberSchema, createClassSchema, parseForm } from "@yanpb/shared-validation";
import { actionError, actionSuccess, formValue, type ActionState } from "@/lib/action-result";
import { getActiveOrgContext, requireUser, type MembershipContext } from "@/lib/auth/session";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createServerClient } from "@/lib/supabase/server";

const classStatusSchema = z.object({
  classId: z.string().uuid("班级不存在"),
  status: z.enum(["active", "archived"]),
});

const removeClassMemberSchema = z.object({
  classId: z.string().uuid("班级不存在"),
  userId: z.string().uuid("请选择要移除的成员"),
});

type ClassContextResult =
  | { ok: true; ctx: MembershipContext; classRow: ClassRow; canManage: boolean }
  | { ok: false; message: string };

/** Resolves org context + class row and whether the caller may manage the class. */
async function resolveClassContext(orgSlug: string, classId: string): Promise<ClassContextResult> {
  const session = await requireUser();
  const ctx = await getActiveOrgContext(orgSlug);
  const supabase = await createServerClient();

  const { data: classRow, error } = await supabase
    .from("classes")
    .select("*")
    .eq("id", classId)
    .eq("org_id", ctx.org.id)
    .maybeSingle();

  if (error) {
    logServerError("classes.resolveContext", error);
    return { ok: false, message: toUserMessage(error) };
  }
  if (!classRow) return { ok: false, message: "班级不存在或不属于当前机构" };

  const { data: myClassMember } = await supabase
    .from("class_members")
    .select("*")
    .eq("class_id", classId)
    .eq("user_id", session.user.id)
    .eq("status", "active")
    .maybeSingle();

  return {
    ok: true,
    ctx,
    classRow,
    canManage: canManageClass(ctx.role, myClassMember?.role ?? null),
  };
}

/** Creates a class inside the organization. Managers only (owner/admin/coach). */
export async function createClassAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const orgSlug = formValue(formData, "orgSlug");
  if (!orgSlug) return actionError("缺少机构标识，请刷新页面后重试");

  const parsed = parseForm(formData, createClassSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const ctx = await getActiveOrgContext(orgSlug);
  if (!isOrgManager(ctx.role)) return actionError("没有权限创建班级");
  if (parsed.data.orgId !== ctx.org.id) return actionError("机构信息不匹配，请刷新页面后重试");

  const supabase = await createServerClient();
  const { error } = await supabase.rpc("create_class", {
    p_org_id: ctx.org.id,
    p_name: parsed.data.name,
    p_code: parsed.data.code,
    p_description: parsed.data.description ? parsed.data.description : null,
    p_term: parsed.data.term ? parsed.data.term : null,
  });

  if (error) {
    logServerError("classes.create", error);
    return actionError(toUserMessage(error));
  }

  revalidatePath(`/org/${ctx.org.slug}`, "layout");
  return actionSuccess(`班级「${parsed.data.name}」已创建`);
}

/** Archives or restores a class. Class managers only. */
export async function setClassStatusAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const orgSlug = formValue(formData, "orgSlug");
  if (!orgSlug) return actionError("缺少机构标识，请刷新页面后重试");

  const parsed = parseForm(formData, classStatusSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const resolved = await resolveClassContext(orgSlug, parsed.data.classId);
  if (!resolved.ok) return actionError(resolved.message);
  if (!resolved.canManage) return actionError("没有权限管理该班级");

  if (resolved.classRow.status === parsed.data.status) {
    return actionSuccess("班级状态未发生变化");
  }

  const supabase = await createServerClient();
  const { error } = await supabase
    .from("classes")
    .update({ status: parsed.data.status })
    .eq("id", resolved.classRow.id)
    .eq("org_id", resolved.ctx.org.id);

  if (error) {
    logServerError("classes.setStatus", error);
    return actionError(toUserMessage(error));
  }

  revalidatePath(`/org/${resolved.ctx.org.slug}/classes`, "layout");
  return actionSuccess(parsed.data.status === "archived" ? "班级已归档" : "班级已恢复");
}

/** Adds an existing organization member to a class with a class role. */
export async function addClassMemberAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const orgSlug = formValue(formData, "orgSlug");
  if (!orgSlug) return actionError("缺少机构标识，请刷新页面后重试");

  // Empty select values are sent as "" by HTML forms; drop them so the optional
  // schema fields apply instead of failing UUID validation with a raw message.
  if (!formValue(formData, "userId")) formData.delete("userId");

  const parsed = parseForm(formData, addClassMemberSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  if (!parsed.data.userId) {
    return parsed.data.email
      ? actionError("暂不支持按邮箱添加成员，请从机构成员列表中选择")
      : actionError("请选择要添加的机构成员");
  }

  const resolved = await resolveClassContext(orgSlug, parsed.data.classId);
  if (!resolved.ok) return actionError(resolved.message);
  if (!resolved.canManage) return actionError("没有权限管理该班级");
  if (resolved.classRow.status === "archived") return actionError("班级已归档，无法添加成员");

  const supabase = await createServerClient();
  const { data: targetMember, error: targetError } = await supabase
    .from("organization_members")
    .select("*")
    .eq("org_id", resolved.ctx.org.id)
    .eq("user_id", parsed.data.userId)
    .eq("status", "active")
    .maybeSingle();

  if (targetError) {
    logServerError("classes.addMember.target", targetError);
    return actionError(toUserMessage(targetError));
  }
  if (!targetMember) return actionError("该用户不是本机构的有效成员，请先邀请加入机构");

  if (parsed.data.role === "instructor" && !hasOrgRole(targetMember.role, ORG_MANAGER_ROLES)) {
    return actionError("主讲教练需要机构角色为所有者、管理员或教练");
  }

  const { data: existing } = await supabase
    .from("class_members")
    .select("*")
    .eq("class_id", resolved.classRow.id)
    .eq("user_id", parsed.data.userId)
    .eq("status", "active")
    .maybeSingle();

  if (existing) return actionError("该成员已在班级中");

  const { error } = await supabase.rpc("add_class_member", {
    p_class_id: resolved.classRow.id,
    p_user_id: parsed.data.userId,
    p_role: parsed.data.role,
  });

  if (error) {
    logServerError("classes.addMember", error);
    return actionError(toUserMessage(error));
  }

  revalidatePath(`/org/${resolved.ctx.org.slug}/classes/${resolved.classRow.id}`, "layout");
  return actionSuccess("成员已添加到班级");
}

/** Removes a member from a class. Class managers only. */
export async function removeClassMemberAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const orgSlug = formValue(formData, "orgSlug");
  if (!orgSlug) return actionError("缺少机构标识，请刷新页面后重试");

  const parsed = parseForm(formData, removeClassMemberSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const resolved = await resolveClassContext(orgSlug, parsed.data.classId);
  if (!resolved.ok) return actionError(resolved.message);
  if (!resolved.canManage) return actionError("没有权限管理该班级");

  const supabase = await createServerClient();
  const { data: member } = await supabase
    .from("class_members")
    .select("*")
    .eq("class_id", resolved.classRow.id)
    .eq("user_id", parsed.data.userId)
    .eq("status", "active")
    .maybeSingle();

  if (!member) return actionError("该成员不在班级中");

  const { error } = await supabase.rpc("remove_class_member", {
    p_class_id: resolved.classRow.id,
    p_user_id: parsed.data.userId,
  });

  if (error) {
    logServerError("classes.removeMember", error);
    return actionError(toUserMessage(error));
  }

  revalidatePath(`/org/${resolved.ctx.org.slug}/classes/${resolved.classRow.id}`, "layout");
  return actionSuccess("成员已移出班级");
}
