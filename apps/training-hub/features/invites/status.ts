import type { Invite } from "@yanpb/database-types";

export type InviteStatus = "active" | "expired" | "revoked" | "exhausted";

export const INVITE_STATUS_LABELS: Record<InviteStatus, string> = {
  active: "可用",
  expired: "已过期",
  revoked: "已撤销",
  exhausted: "已用完",
};

export const INVITE_STATUS_VARIANTS: Record<
  InviteStatus,
  "default" | "secondary" | "success" | "warning" | "outline" | "destructive"
> = {
  active: "success",
  expired: "outline",
  revoked: "destructive",
  exhausted: "warning",
};

/** Derived invite state used for badges and for hiding the revoke action. */
export function getInviteStatus(
  invite: Pick<Invite, "revoked_at" | "expires_at" | "used_count" | "max_uses">,
): InviteStatus {
  if (invite.revoked_at) return "revoked";
  if (new Date(invite.expires_at).getTime() <= Date.now()) return "expired";
  if (invite.used_count >= invite.max_uses) return "exhausted";
  return "active";
}
