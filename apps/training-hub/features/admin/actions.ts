"use server";

/**
 * Write operations of the platform admin area.
 *
 * Authorization is enforced here on the server (never only by hiding buttons):
 * `requirePlatformAdmin()` runs first in every action, so the read-only
 * `support` role receives a 404 even if it crafts a request by hand.
 *
 * Every write goes through a SECURITY DEFINER RPC that re-checks the caller and
 * appends `training.audit_logs` itself (permission matrix §1.2 rule 5 / T-15):
 * - `public.set_organization_status`      → audit `org.status_changed`
 * - `public.review_publication`           → audit `publication.reviewed`
 * - `public.grant_platform_role`          → audit `platform_role.granted`
 * - `public.revoke_platform_role`         → audit `platform_role.revoked`
 * No service_role client is used here (migration 0015 provides the RPCs).
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { organizationStatusSchema, parseForm, publicationReviewSchema } from "@yanpb/shared-validation";
import { actionError, actionSuccess, type ActionState } from "@/lib/action-result";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createServerClient } from "@/lib/supabase/server";

/** Platform-admin-only schema (no shared counterpart exists yet). */
const supportRoleChangeSchema = z.object({
  userId: z.string().uuid("用户标识不正确"),
  intent: z.enum(["grant", "revoke"]),
});

/* -------------------------------------------------------------------------- */
/* organizations: suspend / re-activate                                       */
/* -------------------------------------------------------------------------- */

export async function setOrganizationStatusAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  // Server-side gate: support is read-only (UI also hides the button).
  await requirePlatformAdmin();

  const parsed = parseForm(formData, organizationStatusSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);
  const { orgId, status } = parsed.data;

  const supabase = await createServerClient();
  const { error } = await supabase.rpc("set_organization_status", {
    p_org_id: orgId,
    p_status: status,
  });
  if (error) {
    logServerError("admin.organizations.set_status", error);
    return actionError(toUserMessage(error));
  }

  // Audit is written inside `set_organization_status` (permission matrix T-15).
  revalidatePath("/admin/organizations");
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/audit-logs");
  return actionSuccess(status === "suspended" ? "机构已停用。" : "机构已启用。");
}

/* -------------------------------------------------------------------------- */
/* marketplace: approve / reject publications                                 */
/* -------------------------------------------------------------------------- */

export async function reviewPublicationAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requirePlatformAdmin();

  const parsed = parseForm(formData, publicationReviewSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);
  const { publicationId, decision, note } = parsed.data;

  const trimmedNote = note?.trim() ?? "";
  if (decision === "rejected" && !trimmedNote) {
    return actionError("驳回上架申请时必须填写审核备注。", {
      note: ["请填写驳回原因，便于题单作者修改后重新提交。"],
    });
  }

  const supabase = await createServerClient();
  const { error } = await supabase.rpc("review_publication", {
    p_publication_id: publicationId,
    p_decision: decision,
    p_note: trimmedNote.length > 0 ? trimmedNote : null,
  });
  if (error) {
    logServerError("admin.marketplace.review", error);
    return actionError(toUserMessage(error));
  }

  // Audit is written inside `review_publication` (permission matrix T-15).
  revalidatePath("/admin/marketplace");
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/audit-logs");
  return actionSuccess(decision === "approved" ? "已通过上架审核。" : "已驳回上架申请。");
}

/* -------------------------------------------------------------------------- */
/* users: grant / revoke the `support` platform role                          */
/* -------------------------------------------------------------------------- */

/**
 * `public.grant_platform_role` / `public.revoke_platform_role` (migration 0015)
 * are SECURITY DEFINER RPCs that:
 *   - verify `app_private.is_platform_admin()` inside the database as well;
 *   - write `training.audit_logs` themselves (`platform_role.granted/revoked`);
 *   - are idempotent;
 *   - refuse to remove the last `platform_admin`.
 * The front end additionally limits the mutation surface to `role = 'support'`
 * and refuses self-edits, and surfaces the RPC's Chinese error messages.
 */
export async function setSupportRoleAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const session = await requirePlatformAdmin();

  const parsed = parseForm(formData, supportRoleChangeSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);
  const { userId, intent } = parsed.data;

  if (userId === session.user.id) {
    return actionError("不能修改自己的平台角色。");
  }

  const supabase = await createServerClient();

  // Resolve the target profile first for a friendly message. `profiles` is
  // readable by platform staff through `profiles_select_platform_staff` (0015).
  const { data: target, error: targetError } = await supabase
    .from("profiles")
    .select("id, display_name")
    .eq("id", userId)
    .maybeSingle();
  if (targetError) {
    logServerError("admin.users.target", targetError);
    return actionError(toUserMessage(targetError));
  }
  if (!target) return actionError("目标用户不存在（需先完成注册）。");

  const { data: existing, error: existingError } = await supabase
    .from("platform_roles")
    .select("id")
    .eq("user_id", userId)
    .eq("role", "support")
    .maybeSingle();
  if (existingError) {
    logServerError("admin.users.existing_role", existingError);
    return actionError(toUserMessage(existingError));
  }

  if (intent === "grant") {
    if (existing) return actionError(`${target.display_name} 已经是平台支持角色。`);

    const { error } = await supabase.rpc("grant_platform_role", {
      p_user_id: userId,
      p_role: "support",
    });
    if (error) {
      logServerError("admin.users.grant", error);
      return actionError(toUserMessage(error));
    }

    revalidatePath("/admin/users");
    revalidatePath("/admin/dashboard");
    revalidatePath("/admin/audit-logs");
    return actionSuccess(`已授予 ${target.display_name} 平台支持角色。`);
  }

  if (!existing) return actionError("该用户当前没有平台支持角色。");

  const { error } = await supabase.rpc("revoke_platform_role", {
    p_user_id: userId,
    p_role: "support",
  });
  if (error) {
    logServerError("admin.users.revoke", error);
    return actionError(toUserMessage(error));
  }

  revalidatePath("/admin/users");
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/audit-logs");
  return actionSuccess(`已撤销 ${target.display_name} 的平台支持角色。`);
}
