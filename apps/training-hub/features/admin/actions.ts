"use server";

/**
 * Write operations of the platform admin area.
 *
 * Authorization is enforced here on the server (never only by hiding buttons):
 * `requirePlatformAdmin()` runs first in every action, so the read-only
 * `support` role receives a 404 even if it crafts a request by hand.
 *
 * Database-level privilege escalation is still the final gate: organization
 * status changes and marketplace reviews go through SECURITY DEFINER RPCs that
 * re-check the caller and append `training.audit_logs` rows (permission matrix
 * §1.2 rule 5 / test T-15).
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Json } from "@yanpb/database-types";
import { organizationStatusSchema, parseForm, publicationReviewSchema } from "@yanpb/shared-validation";
import { actionError, actionSuccess, type ActionState } from "@/lib/action-result";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerClient } from "@/lib/supabase/server";

/** Platform-admin-only schema (no shared counterpart exists yet). */
const supportRoleChangeSchema = z.object({
  userId: z.string().uuid("用户标识不正确"),
  intent: z.enum(["grant", "revoke"]),
  note: z.string().trim().max(200, "备注最多 200 个字符").optional(),
});

type AdminClient = ReturnType<typeof createAdminClient>;

/**
 * Appends one platform-role audit row.
 *
 * `training.audit_logs` has no client-facing INSERT policy (append-only, written
 * by privileged functions only), therefore the service-role client is required
 * here. The caller has already passed `requirePlatformAdmin()` and the row only
 * describes a `support` role change on a non-self target.
 */
async function writePlatformRoleAudit(
  admin: AdminClient,
  entry: {
    actorId: string;
    action: string;
    objectId: string;
    before: Json | null;
    after: Json | null;
  },
): Promise<void> {
  const { error } = await admin.schema("training").from("audit_logs").insert({
    org_id: null,
    actor_id: entry.actorId,
    action: entry.action,
    object_type: "platform_role",
    object_id: entry.objectId,
    before_summary: entry.before,
    after_summary: entry.after,
  });
  if (error) logServerError("admin.users.audit", error);
}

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
  return actionSuccess(decision === "approved" ? "已通过上架审核。" : "已驳回上架申请。");
}

/* -------------------------------------------------------------------------- */
/* users: grant / revoke the `support` platform role                          */
/* -------------------------------------------------------------------------- */

/**
 * Why this action needs the service-role client:
 *
 * 1. `public.platform_roles` deliberately has *no* client-facing write policy
 *    (permission matrix §2.1: writing platform roles is P-level only, there is
 *    no client write path at all), so an INSERT/DELETE with the session client
 *    would always fail with 42501.
 * 2. The explicit authorization check is `requirePlatformAdmin()` above: only
 *    `platform_admin` gets here, and `support` is rejected with 404.
 * 3. The mutation surface is intentionally tiny: only `role = 'support'` can be
 *    granted/removed, never `platform_admin`, and never the caller's own roles.
 * 4. Every change appends a `training.audit_logs` row (through the same
 *    elevated client, because audit logs are append-only and not client-writable).
 */
export async function setSupportRoleAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const session = await requirePlatformAdmin();

  const parsed = parseForm(formData, supportRoleChangeSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);
  const { userId, intent, note } = parsed.data;

  if (userId === session.user.id) {
    return actionError("不能修改自己的平台角色。");
  }

  let admin: AdminClient;
  try {
    admin = createAdminClient();
  } catch (error) {
    logServerError("admin.users.admin_client", error);
    return actionError(toUserMessage(error));
  }

  const { data: target, error: targetError } = await admin
    .from("profiles")
    .select("id, display_name")
    .eq("id", userId)
    .maybeSingle();
  if (targetError) {
    logServerError("admin.users.target", targetError);
    return actionError(toUserMessage(targetError));
  }
  if (!target) return actionError("目标用户不存在。");

  const { data: existing, error: existingError } = await admin
    .from("platform_roles")
    .select("id")
    .eq("user_id", userId)
    .eq("role", "support")
    .maybeSingle();
  if (existingError) {
    logServerError("admin.users.existing_role", existingError);
    return actionError(toUserMessage(existingError));
  }

  const trimmedNote = note?.trim() ?? "";
  const auditBase = {
    actorId: session.user.id,
    objectId: userId,
    action: "",
    before: null as Json | null,
    after: null as Json | null,
  };

  if (intent === "grant") {
    if (existing) return actionError(`${target.display_name} 已经是平台支持角色。`);

    const { error } = await admin.from("platform_roles").insert({
      user_id: userId,
      role: "support",
      granted_by: session.user.id,
      note: trimmedNote.length > 0 ? trimmedNote : null,
    });
    if (error) {
      logServerError("admin.users.grant", error);
      return actionError(toUserMessage(error));
    }

    await writePlatformRoleAudit(admin, {
      ...auditBase,
      action: "platform.role.support_granted",
      after: {
        role: "support",
        user_id: userId,
        display_name: target.display_name,
        note: trimmedNote.length > 0 ? trimmedNote : null,
      },
    });

    revalidatePath("/admin/users");
    return actionSuccess(`已授予 ${target.display_name} 平台支持角色。`);
  }

  if (!existing) return actionError("该用户当前没有平台支持角色。");

  const { error } = await admin.from("platform_roles").delete().eq("id", existing.id);
  if (error) {
    logServerError("admin.users.revoke", error);
    return actionError(toUserMessage(error));
  }

  await writePlatformRoleAudit(admin, {
    ...auditBase,
    action: "platform.role.support_revoked",
    before: {
      role: "support",
      user_id: userId,
      display_name: target.display_name,
    },
  });

  revalidatePath("/admin/users");
  return actionSuccess(`已撤销 ${target.display_name} 的平台支持角色。`);
}
