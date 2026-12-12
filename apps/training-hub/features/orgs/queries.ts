import type { OrgRole, OrganizationMemberRow, Profile } from "@yanpb/database-types";
import { ORG_ROLES } from "@yanpb/shared-types";
import { toUserMessage } from "@/lib/errors";
import { createServerClient } from "@/lib/supabase/server";

/**
 * Shared query result for tenant pages: pages render an inline, user-readable
 * error state instead of throwing, so a single failed query never blanks the
 * whole route.
 */
export type QueryResult<T> = { ok: true; data: T } | { ok: false; message: string };

export type OrgRoleCount = { role: OrgRole; count: number };

export type OrgRecentMember = { member: OrganizationMemberRow; profile: Profile | null };

export type OrgOverviewData = {
  memberCount: number;
  classCount: number;
  /** `null` when the training module is not available yet (Phase 3 tables). */
  publishedAssignmentCount: number | null;
  roleCounts: OrgRoleCount[];
  recentMembers: OrgRecentMember[];
};

/** Aggregated dashboard data for one organization, built from separate queries. */
export async function getOrgOverview(orgId: string): Promise<QueryResult<OrgOverviewData>> {
  const supabase = await createServerClient();

  const [memberCountResult, classCountResult, roleResult, recentResult] = await Promise.all([
    supabase
      .from("organization_members")
      .select("*", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("status", "active"),
    supabase.from("classes").select("*", { count: "exact", head: true }).eq("org_id", orgId),
    supabase.from("organization_members").select("role").eq("org_id", orgId).eq("status", "active"),
    supabase
      .from("organization_members")
      .select("*")
      .eq("org_id", orgId)
      .eq("status", "active")
      .order("joined_at", { ascending: false })
      .limit(8),
  ]);

  const failed =
    memberCountResult.error ?? classCountResult.error ?? roleResult.error ?? recentResult.error;
  if (failed) return { ok: false, message: toUserMessage(failed) };

  const roleCounter = new Map<OrgRole, number>();
  for (const row of roleResult.data ?? []) {
    roleCounter.set(row.role, (roleCounter.get(row.role) ?? 0) + 1);
  }
  const roleCounts: OrgRoleCount[] = ORG_ROLES.map((role) => ({
    role,
    count: roleCounter.get(role) ?? 0,
  }));

  const recentRows = recentResult.data ?? [];
  const userIds = recentRows.map((row) => row.user_id);
  let profiles: Profile[] = [];
  if (userIds.length > 0) {
    const { data } = await supabase.from("profiles").select("*").in("id", userIds);
    profiles = data ?? [];
  }
  const profileMap = new Map(profiles.map((profile) => [profile.id, profile]));

  // Published assignments live in the `training` schema (Phase 3). Treat a
  // missing table as "module not available" instead of failing the dashboard.
  let publishedAssignmentCount: number | null = null;
  try {
    const training = supabase.schema("training");
    const { count, error } = await training
      .from("assignments")
      .select("*", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("status", "published");
    if (!error) publishedAssignmentCount = count ?? 0;
  } catch {
    publishedAssignmentCount = null;
  }

  return {
    ok: true,
    data: {
      memberCount: memberCountResult.count ?? recentRows.length,
      classCount: classCountResult.count ?? 0,
      publishedAssignmentCount,
      roleCounts,
      recentMembers: recentRows.map((member) => ({
        member,
        profile: profileMap.get(member.user_id) ?? null,
      })),
    },
  };
}
