import { selectOrg } from "@/lib/auth/workflow";
/**
 * /coach/* 路由不带 orgSlug，机构上下文由「当前用户 + 可选 ?org= 参数」推导：
 * 1. getMyMemberships() 取全部机构成员关系；
 * 2. 按权限过滤（任务管理 = isOrgManager；审核队列允许 assistant，RLS 兜底）；
 * 3. ?org= 命中则选中，未指定时按工作区偏好排序。
 *
 * 安全注意：?org= 只用于「在本人的机构列表中选择」，绝不会放宽 RLS；
 * 所有查询仍显式 `.eq("org_id", org.id)`，写操作在 Server Action 内二次校验角色。
 */
import {
  getMyClasses,
  getMyMemberships,
  requireUser,
  type MembershipSummary,
} from "@/lib/auth/session";
import { isOrgManager } from "@yanpb/auth-helpers";
import type { ClassMember, ClassRow, OrgRole } from "@yanpb/database-types";

export type SearchParamsInput = Record<string, string | string[] | undefined>;

export type CoachingOrgContext = {
  /** 当前选中的机构（含当前用户在该机构的角色）。 */
  membership: MembershipSummary;
  role: OrgRole;
  /** 当前用户拥有所需权限的全部机构，用于机构切换。 */
  options: MembershipSummary[];
  /** 是否具备机构管理层角色（owner/admin/coach）。 */
  canManage: boolean;
};

export function readSearchParam(searchParams: SearchParamsInput, key: string): string | undefined {
  const value = searchParams[key];
  if (Array.isArray(value)) return value[0];
  return value;
}

export function readPageParam(searchParams: SearchParamsInput): number {
  const raw = Number.parseInt(readSearchParam(searchParams, "page") ?? "1", 10);
  return Number.isFinite(raw) && raw > 0 ? raw : 1;
}

/** 构造带筛选参数的查询串（空值自动省略）。 */
export function buildQueryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export function isReviewerRole(role: OrgRole | null | undefined): boolean {
  return isOrgManager(role) || role === "assistant";
}

/**
 * 解析当前教练机构上下文。
 * - 默认要求 isOrgManager（任务创建/状态流转）；
 * - `allowAssistant: true` 时放行助教（审核队列：助教可审授权班级，最终由 RLS/RPC 裁决）。
 */
export async function resolveCoachingOrg(options?: {
  orgParam?: string;
  allowAssistant?: boolean;
}): Promise<CoachingOrgContext | null> {
  await requireUser();
  const memberships = await getMyMemberships();
  const allowedOrgs = memberships.filter((membership) =>
    options?.allowAssistant ? isReviewerRole(membership.role) : isOrgManager(membership.role),
  );

  const active = memberships.find((m) => isOrgManager(m.role) || m.role === "assistant");
  const selected = selectOrg(allowedOrgs, options?.orgParam ?? active?.orgId);
  if (!selected) return null;

  return {
    membership: selected,
    role: selected.role,
    options: allowedOrgs,
    canManage: isOrgManager(selected.role),
  };
}

export type ManagedClass = {
  classRow: ClassRow;
  classRole: ClassMember["role"];
};

/** 当前用户在机构内可管理的班级（仅 active），复用 lib/auth/session 的 getMyClasses。 */
export async function loadSelectableClasses(orgId: string): Promise<ManagedClass[]> {
  const rows = await getMyClasses(orgId);
  return rows
    .filter(({ classRow }) => classRow.status === "active")
    .map(({ classRow, classRole }) => ({ classRow, classRole }));
}
