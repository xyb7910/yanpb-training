import type { OrgRole, OrganizationMemberRow, Profile } from "@yanpb/database-types";
import { toUserMessage } from "@/lib/errors";
import { createServerClient } from "@/lib/supabase/server";
import type { QueryResult } from "@/features/orgs/queries";

export type OrgMemberListItem = { member: OrganizationMemberRow; profile: Profile | null };

export type OrgMemberListData = {
  rows: OrgMemberListItem[];
  total: number;
  page: number;
  pageCount: number;
};

export type OrgMemberOption = { userId: string; displayName: string; role: OrgRole };

/** PostgREST `or`/`ilike` filter terms must not carry filter syntax characters. */
function sanitizeSearchTerm(term: string): string {
  return term
    .replace(/[%_,().\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Paginated organization roster.
 *
 * Search matches the public profile display/real name. Emails live in
 * `auth.users` (not exposed to PostgREST) and are intentionally not queried
 * here: the member directory must not leak auth identities across tenants.
 */
export async function listOrgMembers(params: {
  orgId: string;
  q?: string;
  role?: OrgRole;
  page: number;
  pageSize: number;
}): Promise<QueryResult<OrgMemberListData>> {
  const { orgId, q, role, page, pageSize } = params;
  const supabase = await createServerClient();

  let matchedUserIds: string[] | null = null;

  if (q) {
    const term = sanitizeSearchTerm(q);
    if (!term) {
      return { ok: true, data: { rows: [], total: 0, page: 1, pageCount: 0 } };
    }

    const { data: profiles, error: profileError } = await supabase
      .from("profiles")
      .select("id")
      .or(`display_name.ilike.%${term}%,real_name.ilike.%${term}%`)
      .limit(200);

    if (profileError) return { ok: false, message: toUserMessage(profileError) };

    matchedUserIds = (profiles ?? []).map((profile) => profile.id);
    if (matchedUserIds.length === 0) {
      return { ok: true, data: { rows: [], total: 0, page: 1, pageCount: 0 } };
    }
  }

  let query = supabase
    .from("organization_members")
    .select("*", { count: "exact" })
    .eq("org_id", orgId)
    .eq("status", "active");

  if (role) query = query.eq("role", role);
  if (matchedUserIds) query = query.in("user_id", matchedUserIds);

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, count, error } = await query
    .order("joined_at", { ascending: false })
    .range(from, to);
  if (error) return { ok: false, message: toUserMessage(error) };

  const members = data ?? [];
  const userIds = members.map((member) => member.user_id);
  let profiles: Profile[] = [];
  if (userIds.length > 0) {
    const { data: profileRows } = await supabase.from("profiles").select("*").in("id", userIds);
    profiles = profileRows ?? [];
  }
  const profileMap = new Map(profiles.map((profile) => [profile.id, profile]));

  const total = count ?? members.length;
  return {
    ok: true,
    data: {
      rows: members.map((member) => ({
        member,
        profile: profileMap.get(member.user_id) ?? null,
      })),
      total,
      page,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

/**
 * Lightweight roster used by selects (class member adding, ownership transfer).
 * Returns an empty list on failure so pages can still render.
 */
export async function listMemberDirectory(orgId: string, limit = 500): Promise<OrgMemberOption[]> {
  const supabase = await createServerClient();

  const { data, error } = await supabase
    .from("organization_members")
    .select("*")
    .eq("org_id", orgId)
    .eq("status", "active")
    .order("joined_at", { ascending: false })
    .limit(limit);

  if (error || !data || data.length === 0) return [];

  const userIds = data.map((member) => member.user_id);
  const { data: profiles } = await supabase.from("profiles").select("*").in("id", userIds);
  const profileMap = new Map((profiles ?? []).map((profile) => [profile.id, profile]));

  return data.map((member) => ({
    userId: member.user_id,
    displayName: profileMap.get(member.user_id)?.display_name ?? "未命名成员",
    role: member.role,
  }));
}
