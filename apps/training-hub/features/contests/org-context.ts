import { selectOrg } from "@/lib/auth/workflow";
/**
 * /coach/contests 路由不带 orgSlug，机构上下文由「当前用户 + 可选 ?org= 参数」推导：
 * 1. getMyMemberships() 取全部机构成员关系；
 * 2. 按权限过滤（模拟赛页面 = 教练及以上；助教只读由 RLS 兜底，这里默认不放行）；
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

export type ContestOrgContext = {
  membership: MembershipSummary;
  role: OrgRole;
  /** 当前用户可进入模拟赛工作台的全部机构（用于机构切换）。 */
  options: MembershipSummary[];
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

/**
 * 解析当前教练机构上下文。
 * 模拟赛的创建/确认成绩/冻结榜单都要求机构管理层（owner/admin/coach），
 * 前端据此隐藏入口，服务端与 RLS/RPC 仍是最终裁决。
 * `allowAssistant: true` 时放行助教只读查看（权限矩阵：助教可读授权范围内的比赛配置），
 * 写操作按钮由 `canManage` 控制，Server Action 仍二次校验。
 */
export async function resolveContestOrg(options?: {
  orgParam?: string;
  allowAssistant?: boolean;
}): Promise<ContestOrgContext | null> {
  await requireUser();
  const memberships = await getMyMemberships();
  const allowedOrgs = memberships.filter(
    (membership) =>
      isOrgManager(membership.role) ||
      (options?.allowAssistant === true && membership.role === "assistant"),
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

/** 当前用户在机构内可管理的 active 班级（发布对象多选）。 */
export async function loadContestClasses(orgId: string): Promise<ManagedClass[]> {
  const rows = await getMyClasses(orgId);
  return rows
    .filter(({ classRow }) => classRow.status === "active")
    .map(({ classRow, classRole }) => ({ classRow, classRole }));
}
