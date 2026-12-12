import { cache } from "react";
import { isOrgManager } from "@yanpb/auth-helpers";
import type { Organization, OrgRole } from "@yanpb/database-types";
import { getMyMemberships, requireUser, type MembershipSummary } from "@/lib/auth/session";
import { createServerClient } from "@/lib/supabase/server";

/**
 * Shared coach-workspace resolver for the `/coach` route group.
 *
 * Ownership note: this module lives under `features/problems` because the coach-a
 * agent owns both `features/problems/**` and `features/training-sets/**`; both
 * areas need the same "which organization am I acting as coach in" resolution.
 *
 * The `/coach` URLs intentionally carry no org slug, so the active organization is
 * derived from the caller's memberships: the preferred eligible organization in which the user
 * holds a manager role (owner/admin/coach). Everything else is server-side RLS
 * guarded, and every query still pins `org_id` explicitly.
 */
export type CoachWorkspace = {
  userId: string;
  email: string | null;
  org: Organization;
  role: OrgRole;
  memberships: MembershipSummary[];
};

export const getCoachWorkspace = cache(async (): Promise<CoachWorkspace | null> => {
  const session = await requireUser();
  const memberships = await getMyMemberships();

  const manager = memberships.find(
    (membership) => isOrgManager(membership.role) || membership.role === "assistant",
  );
  if (!manager || !isOrgManager(manager.role)) return null;

  const supabase = await createServerClient();
  const { data: org } = await supabase
    .from("organizations")
    .select("*")
    .eq("id", manager.orgId)
    .maybeSingle();
  if (!org) return null;

  return {
    userId: session.user.id,
    email: session.user.email,
    org,
    role: manager.role,
    memberships,
  };
});

/** Whether the caller can access the coach workspace at all. */
export function hasCoachMembership(memberships: MembershipSummary[]): boolean {
  return memberships.some((membership) => isOrgManager(membership.role));
}
