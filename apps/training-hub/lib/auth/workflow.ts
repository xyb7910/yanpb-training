import { isOrgManager } from "@yanpb/auth-helpers";
import type { MembershipSummary } from "./session";

type Membership = Pick<MembershipSummary, "orgId" | "role" | "slug">;

export function workspaceHome(members: Membership[], roles: string[]) {
  if (roles.includes("platform_admin") || roles.includes("support")) return "/admin/dashboard";
  const staff = members[0];
  if (!staff || staff.role === "student") return "/student/home";
  if (staff.role === "assistant") return "/coach/submissions";
  if (staff.role === "coach") return "/coach/dashboard";
  return `/org/${staff.slug}/dashboard`;
}

// Never substitute a different organization for an explicit selection.
export function selectOrg<T extends Pick<Membership, "orgId">>(allowed: T[], requested?: string) {
  return requested === undefined
    ? (allowed[0] ?? null)
    : (allowed.find((m) => m.orgId === requested) ?? null);
}

export function orderedMemberships<T extends Membership>(rows: T[], preferred?: string) {
  return [...rows].sort(
    (a, b) =>
      Number(b.orgId === preferred) - Number(a.orgId === preferred) ||
      Number(isOrgManager(b.role)) - Number(isOrgManager(a.role)) ||
      Number(b.role === "assistant") - Number(a.role === "assistant") ||
      a.slug.localeCompare(b.slug),
  );
}

export function returnPath(path: string, params: URLSearchParams) {
  const query = new URLSearchParams(params);
  query.delete("_rsc");
  const destination = query.size ? path + "?" + query.toString() : path;
  return destination.length <= 300 ? destination : path;
}
