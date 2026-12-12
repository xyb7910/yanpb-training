/**
 * /coach/analytics 路由不带 orgSlug，机构上下文由「当前用户 + 可选 ?org= 参数」推导：
 * 分析页允许教练及以上（助教可查看授权范围，RLS 兜底），学生不可进入。
 */
import { getMyMemberships, requireUser, type MembershipSummary } from "@/lib/auth/session";
import { canViewOrgAnalytics, isOrgManager } from "@yanpb/auth-helpers";
import type { OrgRole } from "@yanpb/database-types";

export type SearchParamsInput = Record<string, string | string[] | undefined>;

export type AnalyticsOrgContext = {
  membership: MembershipSummary;
  role: OrgRole;
  options: MembershipSummary[];
  canManage: boolean;
};

export function readSearchParam(searchParams: SearchParamsInput, key: string): string | undefined {
  const value = searchParams[key];
  if (Array.isArray(value)) return value[0];
  return value;
}

export function buildQueryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export async function resolveAnalyticsOrg(options?: { orgParam?: string }): Promise<AnalyticsOrgContext | null> {
  await requireUser();
  const memberships = await getMyMemberships();
  const allowedOrgs = memberships.filter((membership) => canViewOrgAnalytics(membership.role));

  const selected =
    allowedOrgs.find((membership) => membership.orgId === options?.orgParam) ?? allowedOrgs[0] ?? null;

  if (!selected) return null;

  return {
    membership: selected,
    role: selected.role,
    options: allowedOrgs,
    canManage: isOrgManager(selected.role),
  };
}
