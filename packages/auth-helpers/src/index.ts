import type { ClassRole, OrgRole } from "@yanpb/database-types";

/** Higher number = more authority inside an organization. */
export const ORG_ROLE_RANK: Record<OrgRole, number> = {
  owner: 100,
  admin: 80,
  coach: 60,
  assistant: 40,
  student: 20,
};

export const ORG_MANAGER_ROLES: readonly OrgRole[] = ["owner", "admin", "coach"];
export const ORG_ADMIN_ROLES: readonly OrgRole[] = ["owner", "admin"];
export const CLASS_STAFF_ROLES: readonly ClassRole[] = ["instructor", "assistant"];

export function hasOrgRole(role: OrgRole | null | undefined, allowed: readonly OrgRole[]): boolean {
  if (!role) return false;
  return allowed.includes(role);
}

export function isOrgManager(role: OrgRole | null | undefined): boolean {
  return hasOrgRole(role, ORG_MANAGER_ROLES);
}

export function isOrgAdmin(role: OrgRole | null | undefined): boolean {
  return hasOrgRole(role, ORG_ADMIN_ROLES);
}

export function isOrgOwner(role: OrgRole | null | undefined): boolean {
  return role === "owner";
}

/** Can invite/remove members and change organization roles (owner/admin only). */
export function canManageMembers(role: OrgRole | null | undefined): boolean {
  return isOrgAdmin(role);
}

/** Can create/edit training sets, problems and assignments. */
export function canAuthorContent(role: OrgRole | null | undefined): boolean {
  return isOrgManager(role);
}

/** Can create/edit classes (owners, admins and coaches). */
export function canManageClasses(role: OrgRole | null | undefined): boolean {
  return isOrgManager(role);
}

/** Can create/assign/close assignments. */
export function canManageAssignments(role: OrgRole | null | undefined): boolean {
  return isOrgManager(role);
}

/**
 * Can manage a specific class: organization manager, or the class instructor.
 * Mirrors the database function `can_manage_class`.
 */
export function canManageClass(
  orgRole: OrgRole | null | undefined,
  classRole: ClassRole | null | undefined,
): boolean {
  if (isOrgManager(orgRole)) return true;
  return classRole === "instructor";
}

/**
 * Can review submissions for a specific class: organization manager, class
 * instructor or class assistant. Mirrors `can_review_class`.
 */
export function canReviewClass(
  orgRole: OrgRole | null | undefined,
  classRole: ClassRole | null | undefined,
): boolean {
  if (isOrgManager(orgRole)) return true;
  return classRole === "instructor" || classRole === "assistant";
}

/** Can review submissions when only the organization role is known. */
export function canReviewSubmissions(role: OrgRole | null | undefined): boolean {
  return isOrgManager(role);
}

/** Can view organization-wide analytics. Students only ever see their own data. */
export function canViewOrgAnalytics(role: OrgRole | null | undefined): boolean {
  return role !== null && role !== undefined && role !== "student";
}

/** Can administer the platform (audit, marketplace review, organizations). */
export function isPlatformAdmin(roles: readonly string[] | null | undefined): boolean {
  return Boolean(roles?.includes("platform_admin"));
}

export function isPlatformSupport(roles: readonly string[] | null | undefined): boolean {
  return Boolean(roles?.includes("support") || roles?.includes("platform_admin"));
}

/** Roles a given role is allowed to assign inside the organization. */
export function assignableOrgRoles(actorRole: OrgRole | null | undefined): OrgRole[] {
  switch (actorRole) {
    case "owner":
      return ["owner", "admin", "coach", "assistant", "student"];
    case "admin":
      return ["coach", "assistant", "student"];
    case "coach":
      return ["assistant", "student"];
    default:
      return [];
  }
}

/** Roles a class manager may assign inside a class. */
export function assignableClassRoles(orgRole: OrgRole | null | undefined): ClassRole[] {
  if (isOrgManager(orgRole)) return ["instructor", "assistant", "student"];
  return [];
}
