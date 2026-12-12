import type { ClassMemberRow, ClassRow, Profile } from "@yanpb/database-types";
import { toUserMessage } from "@/lib/errors";
import { createServerClient } from "@/lib/supabase/server";
import type { QueryResult } from "@/features/orgs/queries";

export type ClassListItem = {
  classRow: ClassRow;
  /** Active students, counted from `class_members` in one batch query. */
  studentCount: number;
  memberCount: number;
};

/** Classes of an organization visible to the caller (RLS filters the rest). */
export async function listOrgClasses(orgId: string): Promise<QueryResult<ClassListItem[]>> {
  const supabase = await createServerClient();

  const { data: classes, error } = await supabase
    .from("classes")
    .select("*")
    .eq("org_id", orgId)
    .order("created_at", { ascending: false });

  if (error) return { ok: false, message: toUserMessage(error) };

  const rows = classes ?? [];
  if (rows.length === 0) return { ok: true, data: [] };

  const { data: members, error: memberError } = await supabase
    .from("class_members")
    .select("class_id, role")
    .eq("status", "active")
    .in(
      "class_id",
      rows.map((row) => row.id),
    );

  if (memberError) return { ok: false, message: toUserMessage(memberError) };

  const counts = new Map<string, { total: number; students: number }>();
  for (const member of members ?? []) {
    const current = counts.get(member.class_id) ?? { total: 0, students: 0 };
    current.total += 1;
    if (member.role === "student") current.students += 1;
    counts.set(member.class_id, current);
  }

  return {
    ok: true,
    data: rows.map((classRow) => ({
      classRow,
      studentCount: counts.get(classRow.id)?.students ?? 0,
      memberCount: counts.get(classRow.id)?.total ?? 0,
    })),
  };
}

/**
 * Loads a class only when it belongs to the given organization. Cross-tenant
 * or hidden classes resolve to `null` (rendered as 404 by the page).
 */
export async function getClassForOrg(
  orgId: string,
  classId: string,
): Promise<QueryResult<ClassRow | null>> {
  const supabase = await createServerClient();

  const { data, error } = await supabase
    .from("classes")
    .select("*")
    .eq("id", classId)
    .eq("org_id", orgId)
    .maybeSingle();

  if (error) return { ok: false, message: toUserMessage(error) };
  return { ok: true, data: data ?? null };
}

export type ClassMemberListItem = { member: ClassMemberRow; profile: Profile | null };

/** Active roster of one class with profile display data. */
export async function listClassMembers(
  classId: string,
): Promise<QueryResult<ClassMemberListItem[]>> {
  const supabase = await createServerClient();

  const { data, error } = await supabase
    .from("class_members")
    .select("*")
    .eq("class_id", classId)
    .eq("status", "active")
    .order("joined_at");

  if (error) return { ok: false, message: toUserMessage(error) };

  const members = data ?? [];
  const userIds = members.map((member) => member.user_id);
  let profiles: Profile[] = [];
  if (userIds.length > 0) {
    const { data: profileRows } = await supabase.from("profiles").select("*").in("id", userIds);
    profiles = profileRows ?? [];
  }
  const profileMap = new Map(profiles.map((profile) => [profile.id, profile]));

  return {
    ok: true,
    data: members.map((member) => ({
      member,
      profile: profileMap.get(member.user_id) ?? null,
    })),
  };
}
