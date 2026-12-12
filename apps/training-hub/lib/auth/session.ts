import { orderedMemberships, workspaceHome } from "./workflow";
import { preferredOrg } from "./preference";
import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type {
  ClassMember,
  ClassRow,
  Organization,
  OrganizationMember,
  OrgRole,
  Profile,
} from "@yanpb/database-types";
import { hasSupabaseEnv } from "@/lib/env";
import { createServerClient } from "@/lib/supabase/server";

export type SessionContext = {
  user: { id: string; email: string | null };
  profile: Profile | null;
};

export type MembershipContext = {
  org: Organization;
  membership: OrganizationMember;
  role: OrgRole;
};

export type MembershipSummary = {
  orgId: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  role: OrgRole;
};

/** Current session (user + profile), cached per request. */
export const getSession = cache(async (): Promise<SessionContext | null> => {
  // Without Supabase credentials the app must degrade gracefully (login/status
  // pages render a setup hint instead of crashing the whole route tree).
  if (!hasSupabaseEnv()) return null;

  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  return { user: { id: user.id, email: user.email ?? null }, profile: profile ?? null };
});

async function currentPathname(): Promise<string | null> {
  try {
    const h = await headers();
    return h.get("x-pathname");
  } catch {
    return null;
  }
}

/** Requires an authenticated user; redirects to /login otherwise. */
export async function requireUser(): Promise<SessionContext> {
  const session = await getSession();
  if (session) return session;

  const pathname = await currentPathname();
  const target =
    pathname && pathname !== "/login" ? `/login?next=${encodeURIComponent(pathname)}` : "/login";
  redirect(target);
}

/** All active organizations of the current user. */
export const getMyMemberships = cache(async (): Promise<MembershipSummary[]> => {
  const session = await getSession();
  if (!session) return [];

  const supabase = await createServerClient();
  const { data: memberships, error } = await supabase
    .from("organization_members")
    .select("org_id, role, status")
    .eq("user_id", session.user.id)
    .eq("status", "active");

  if (error || !memberships || memberships.length === 0) return [];

  const orgIds = memberships.map((m) => m.org_id);
  const { data: orgs } = await supabase.from("organizations").select("*").in("id", orgIds);
  const orgMap = new Map((orgs ?? []).map((org) => [org.id, org]));

  const rows = memberships.flatMap((membership) => {
    const org = orgMap.get(membership.org_id);
    if (!org) return [];
    return [
      {
        orgId: org.id,
        name: org.name,
        slug: org.slug,
        logoUrl: org.logo_url,
        role: membership.role,
      },
    ];
  });
  return orderedMemberships(rows, await preferredOrg(session.user.id));
});

/** Resolves the organization context for `/org/[orgSlug]` routes. */
export const getActiveOrgContext = cache(async (orgSlug: string): Promise<MembershipContext> => {
  const session = await requireUser();
  const supabase = await createServerClient();

  const { data: org } = await supabase
    .from("organizations")
    .select("*")
    .eq("slug", orgSlug)
    .maybeSingle();
  if (!org) notFound();

  const { data: membership } = await supabase
    .from("organization_members")
    .select("*")
    .eq("org_id", org.id)
    .eq("user_id", session.user.id)
    .eq("status", "active")
    .maybeSingle();

  // Cross-tenant access is reported as 404 so existence is not disclosed.
  if (!membership) notFound();

  return { org, membership, role: membership.role };
});

/** Throws a 404 unless the current membership role is one of `allowed`. */
export function requireOrgRole(ctx: MembershipContext, allowed: readonly OrgRole[]): void {
  if (!allowed.includes(ctx.role)) notFound();
}

/** Active class memberships of the current user inside one organization. */
export const getMyClassRoles = cache(
  async (orgId: string): Promise<Map<string, ClassMember["role"]>> => {
    const session = await getSession();
    if (!session) return new Map();

    const supabase = await createServerClient();
    const { data: classIds } = await supabase.from("classes").select("id").eq("org_id", orgId);
    if (!classIds || classIds.length === 0) return new Map();

    const { data: members } = await supabase
      .from("class_members")
      .select("class_id, role")
      .eq("user_id", session.user.id)
      .eq("status", "active")
      .in(
        "class_id",
        classIds.map((c) => c.id),
      );

    const map = new Map<string, ClassMember["role"]>();
    for (const member of members ?? []) map.set(member.class_id, member.role);
    return map;
  },
);

/** Class rows (with the caller's class role) the current user can see in an org. */
export const getMyClasses = cache(
  async (orgId: string): Promise<Array<{ classRow: ClassRow; classRole: ClassMember["role"] }>> => {
    const session = await requireUser();
    const supabase = await createServerClient();
    const { data: classes } = await supabase
      .from("classes")
      .select("*")
      .eq("org_id", orgId)
      .order("created_at");
    if (!classes || classes.length === 0) return [];

    const { data: members } = await supabase
      .from("class_members")
      .select("class_id, role")
      .eq("user_id", session.user.id)
      .eq("status", "active")
      .in(
        "class_id",
        classes.map((c) => c.id),
      );

    const roleMap = new Map((members ?? []).map((m) => [m.class_id, m.role]));
    const isManager = ["owner", "admin", "coach"].includes(
      (
        await supabase
          .from("organization_members")
          .select("role")
          .eq("org_id", orgId)
          .eq("user_id", session.user.id)
          .maybeSingle()
      ).data?.role ?? "",
    );

    return classes.flatMap((classRow) => {
      const classRole = roleMap.get(classRow.id);
      if (classRole) return [{ classRow, classRole }];
      // Managers can see every class in their organization; students only theirs.
      if (isManager) return [{ classRow, classRole: "instructor" as const }];
      return [];
    });
  },
);

/** Platform-level roles of the current user. */
export const getPlatformRoles = cache(async (): Promise<string[]> => {
  const session = await getSession();
  if (!session) return [];
  const supabase = await createServerClient();
  const { data } = await supabase
    .from("platform_roles")
    .select("role")
    .eq("user_id", session.user.id);
  return (data ?? []).map((row) => row.role);
});

export async function requirePlatformStaff(): Promise<SessionContext & { roles: string[] }> {
  const session = await requireUser();
  const roles = await getPlatformRoles();
  if (!roles.includes("platform_admin") && !roles.includes("support")) notFound();
  return { ...session, roles };
}

export async function requirePlatformAdmin(): Promise<SessionContext & { roles: string[] }> {
  const session = await requireUser();
  const roles = await getPlatformRoles();
  if (!roles.includes("platform_admin")) notFound();
  return { ...session, roles };
}

/** Home route after login, derived from the caller's memberships. */
export async function resolveHomePath(): Promise<string> {
  const [members, roles] = await Promise.all([getMyMemberships(), getPlatformRoles()]);
  return workspaceHome(members, roles);
}
