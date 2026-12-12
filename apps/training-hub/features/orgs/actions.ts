"use server";

import { rememberOrg } from "@/lib/auth/preference";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isOrgAdmin } from "@yanpb/auth-helpers";
import {
  createOrganizationSchema,
  parseForm,
  updateOrganizationSchema,
  httpUrlSchema,
} from "@yanpb/shared-validation";
import { actionError, actionSuccess, formValue, type ActionState } from "@/lib/action-result";
import { getActiveOrgContext, requireUser } from "@/lib/auth/session";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createServerClient } from "@/lib/supabase/server";

const organizationSettingsSchema = updateOrganizationSchema
  .extend({ logoUrl: z.union([z.literal(""), httpUrlSchema]).optional() })
  .refine((value) => Boolean(value.name && value.name.trim().length >= 2), {
    path: ["name"],
    message: "机构名称至少 2 个字符",
  });

const transferOwnershipSchema = z.object({
  orgSlug: z.string().trim().min(1),
  newOwnerId: z.string().uuid("请选择要转移到的成员"),
});

/** Creates an organization through the tenant RPC, then opens its dashboard. */
export async function createOrganizationAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { user } = await requireUser();

  const parsed = parseForm(formData, createOrganizationSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const supabase = await createServerClient();
  const { data: orgId, error } = await supabase.rpc("create_organization", {
    p_name: parsed.data.name,
    p_slug: parsed.data.slug,
    p_description: parsed.data.description ? parsed.data.description : null,
  });

  if (error) {
    logServerError("orgs.createOrganization", error);
    return actionError(toUserMessage(error));
  }

  if (orgId) await rememberOrg(user.id, orgId);
  revalidatePath("/", "layout");
  redirect(`/org/${parsed.data.slug}/dashboard`);
}

/** Updates organization profile fields (owner/admin only, RLS enforced too). */
export async function updateOrganizationAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const orgSlug = formValue(formData, "orgSlug");
  if (!orgSlug) return actionError("缺少机构标识，请刷新页面后重试");

  const ctx = await getActiveOrgContext(orgSlug);
  if (!isOrgAdmin(ctx.role)) return actionError("没有权限修改机构资料");

  const parsed = parseForm(formData, organizationSettingsSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const supabase = await createServerClient();
  const { error } = await supabase
    .from("organizations")
    .update({
      name: parsed.data.name,
      description: parsed.data.description ? parsed.data.description : null,
      logo_url: parsed.data.logoUrl ? parsed.data.logoUrl : null,
    })
    .eq("id", ctx.org.id);

  if (error) {
    logServerError("orgs.updateOrganization", error);
    return actionError(toUserMessage(error));
  }

  revalidatePath(`/org/${ctx.org.slug}`, "layout");
  return actionSuccess("机构资料已更新");
}

/** Transfers ownership to another active member. Reserved for the current owner. */
export async function transferOwnershipAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = parseForm(formData, transferOwnershipSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const ctx = await getActiveOrgContext(parsed.data.orgSlug);
  if (ctx.role !== "owner") return actionError("只有机构所有者可以转移所有权");

  const session = await requireUser();
  if (parsed.data.newOwnerId === session.user.id) {
    return actionError("不能将所有权转移给自己");
  }

  const supabase = await createServerClient();
  const { data: target, error: targetError } = await supabase
    .from("organization_members")
    .select("*")
    .eq("org_id", ctx.org.id)
    .eq("user_id", parsed.data.newOwnerId)
    .eq("status", "active")
    .maybeSingle();

  if (targetError) {
    logServerError("orgs.transferOwnership.target", targetError);
    return actionError(toUserMessage(targetError));
  }
  if (!target) return actionError("目标成员不在该机构中，请刷新成员列表后重试");

  const { error } = await supabase.rpc("transfer_ownership", {
    p_org_id: ctx.org.id,
    p_new_owner_id: parsed.data.newOwnerId,
  });

  if (error) {
    logServerError("orgs.transferOwnership", error);
    return actionError(toUserMessage(error));
  }

  revalidatePath(`/org/${ctx.org.slug}`, "layout");
  return actionSuccess("所有权已转移，你现在的角色为机构管理员");
}
