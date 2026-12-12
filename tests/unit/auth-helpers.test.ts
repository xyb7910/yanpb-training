import { describe, expect, it } from "vitest";
import type { ClassRole, OrgRole } from "@yanpb/database-types";
import {
  assignableClassRoles,
  assignableOrgRoles,
  canAuthorContent,
  canManageClass,
  canManageClasses,
  canManageMembers,
  canReviewClass,
  canReviewSubmissions,
  canViewOrgAnalytics,
  hasOrgRole,
  isOrgAdmin,
  isOrgManager,
  isOrgOwner,
  isPlatformAdmin,
  isPlatformSupport,
  ORG_ADMIN_ROLES,
  ORG_MANAGER_ROLES,
  ORG_ROLE_RANK,
} from "@yanpb/auth-helpers";

const ORG_ROLE_ORDER: OrgRole[] = ["owner", "admin", "coach", "assistant", "student"];
const MANAGERS: OrgRole[] = ["owner", "admin", "coach"];
const NON_MANAGERS: OrgRole[] = ["assistant", "student"];

describe("ORG_ROLE_RANK", () => {
  it("覆盖全部机构角色且严格递减", () => {
    expect(Object.keys(ORG_ROLE_RANK).sort()).toEqual([...ORG_ROLE_ORDER].sort());
    for (let i = 1; i < ORG_ROLE_ORDER.length; i += 1) {
      const higher = ORG_ROLE_RANK[ORG_ROLE_ORDER[i - 1]!];
      const lower = ORG_ROLE_RANK[ORG_ROLE_ORDER[i]!];
      expect(higher).toBeGreaterThan(lower);
    }
  });

  it("owner 权限最高，student 最低", () => {
    expect(ORG_ROLE_RANK.owner).toBe(100);
    expect(ORG_ROLE_RANK.student).toBe(20);
    expect(ORG_ROLE_RANK.owner).toBeGreaterThan(ORG_ROLE_RANK.admin);
    expect(ORG_ROLE_RANK.coach).toBeGreaterThan(ORG_ROLE_RANK.student);
  });
});

describe("assignableOrgRoles", () => {
  it("owner 可以分配所有机构角色（含 owner）", () => {
    expect(assignableOrgRoles("owner")).toEqual(["owner", "admin", "coach", "assistant", "student"]);
  });

  it("admin 不能分配 owner/admin，只能分配教练及以下", () => {
    expect(assignableOrgRoles("admin")).toEqual(["coach", "assistant", "student"]);
  });

  it("coach 只能分配 assistant/student", () => {
    expect(assignableOrgRoles("coach")).toEqual(["assistant", "student"]);
  });

  it("assistant / student / null / undefined 不能分配任何角色", () => {
    expect(assignableOrgRoles("assistant")).toEqual([]);
    expect(assignableOrgRoles("student")).toEqual([]);
    expect(assignableOrgRoles(null)).toEqual([]);
    expect(assignableOrgRoles(undefined)).toEqual([]);
  });
});

describe("isOrgManager / isOrgAdmin / isOrgOwner / hasOrgRole", () => {
  it("isOrgManager 只对 owner/admin/coach 为真", () => {
    for (const role of ORG_ROLE_ORDER) {
      expect(isOrgManager(role)).toBe(MANAGERS.includes(role));
    }
    for (const role of NON_MANAGERS) {
      expect(isOrgManager(role)).toBe(false);
    }
    expect(isOrgManager(null)).toBe(false);
    expect(isOrgManager(undefined)).toBe(false);
    expect([...ORG_MANAGER_ROLES]).toEqual(MANAGERS);
  });

  it("isOrgAdmin 只对 owner/admin 为真", () => {
    expect(isOrgAdmin("owner")).toBe(true);
    expect(isOrgAdmin("admin")).toBe(true);
    expect(isOrgAdmin("coach")).toBe(false);
    expect(isOrgAdmin("assistant")).toBe(false);
    expect(isOrgAdmin("student")).toBe(false);
    expect(isOrgAdmin(null)).toBe(false);
    expect([...ORG_ADMIN_ROLES]).toEqual(["owner", "admin"]);
  });

  it("isOrgOwner 只对 owner 为真", () => {
    expect(isOrgOwner("owner")).toBe(true);
    for (const role of ["admin", "coach", "assistant", "student"] as OrgRole[]) {
      expect(isOrgOwner(role)).toBe(false);
    }
    expect(isOrgOwner(null)).toBe(false);
  });

  it("hasOrgRole 使用白名单判断，null 直接为假", () => {
    expect(hasOrgRole("coach", ["owner", "admin", "coach"])).toBe(true);
    expect(hasOrgRole("student", ["owner", "admin"])).toBe(false);
    expect(hasOrgRole(null, ["owner"])).toBe(false);
    expect(hasOrgRole(undefined, ["owner"])).toBe(false);
  });
});

describe("canManageClass", () => {
  it("机构管理者可以管理任意班级（不需要班级角色）", () => {
    for (const role of MANAGERS) {
      expect(canManageClass(role, null)).toBe(true);
      expect(canManageClass(role, "student")).toBe(true);
    }
  });

  it("班级主讲（instructor）可以管理该班级，即使机构角色是 student", () => {
    expect(canManageClass("student", "instructor")).toBe(true);
  });

  it("班级助教/学生不能管理班级", () => {
    expect(canManageClass("student", "assistant")).toBe(false);
    expect(canManageClass("student", "student")).toBe(false);
    expect(canManageClass(null, null)).toBe(false);
    expect(canManageClass(undefined, "assistant")).toBe(false);
  });
});

describe("canReviewClass", () => {
  it("机构管理者可以审核任意班级", () => {
    for (const role of MANAGERS) {
      expect(canReviewClass(role, null)).toBe(true);
    }
  });

  it("班级主讲与助教可以审核，班级学生不能", () => {
    const roles: Array<ClassRole | null> = ["instructor", "assistant", "student", null];
    expect(roles.filter((classRole) => canReviewClass("student", classRole))).toEqual([
      "instructor",
      "assistant",
    ]);
  });

  it("没有任何角色时不能审核", () => {
    expect(canReviewClass(null, null)).toBe(false);
    expect(canReviewClass(undefined, undefined)).toBe(false);
  });
});

describe("其他权限辅助函数", () => {
  it("canManageMembers 仅 owner/admin", () => {
    expect(canManageMembers("owner")).toBe(true);
    expect(canManageMembers("admin")).toBe(true);
    expect(canManageMembers("coach")).toBe(false);
    expect(canManageMembers("student")).toBe(false);
    expect(canManageMembers(null)).toBe(false);
  });

  it("内容创作/班级/任务管理仅机构管理者", () => {
    for (const role of ORG_ROLE_ORDER) {
      const expected = MANAGERS.includes(role);
      expect(canAuthorContent(role)).toBe(expected);
      expect(canManageClasses(role)).toBe(expected);
      expect(canReviewSubmissions(role)).toBe(expected);
    }
  });

  it("canViewOrgAnalytics: 学生不可看机构级分析", () => {
    expect(canViewOrgAnalytics("owner")).toBe(true);
    expect(canViewOrgAnalytics("coach")).toBe(true);
    expect(canViewOrgAnalytics("assistant")).toBe(true);
    expect(canViewOrgAnalytics("student")).toBe(false);
    expect(canViewOrgAnalytics(null)).toBe(false);
  });

  it("assignableClassRoles: 仅机构管理者可分配班级角色", () => {
    expect(assignableClassRoles("coach")).toEqual(["instructor", "assistant", "student"]);
    expect(assignableClassRoles("student")).toEqual([]);
    expect(assignableClassRoles(null)).toEqual([]);
  });
});

describe("平台角色", () => {
  it("isPlatformAdmin 仅 platform_admin 为真", () => {
    expect(isPlatformAdmin(["platform_admin"])).toBe(true);
    expect(isPlatformAdmin(["support"])).toBe(false);
    expect(isPlatformAdmin(["support", "platform_admin"])).toBe(true);
    expect(isPlatformAdmin([])).toBe(false);
    expect(isPlatformAdmin(null)).toBe(false);
    expect(isPlatformAdmin(undefined)).toBe(false);
  });

  it("isPlatformSupport 对 support 与 platform_admin 为真", () => {
    expect(isPlatformSupport(["support"])).toBe(true);
    expect(isPlatformSupport(["platform_admin"])).toBe(true);
    expect(isPlatformSupport([])).toBe(false);
    expect(isPlatformSupport(null)).toBe(false);
    expect(isPlatformSupport(undefined)).toBe(false);
  });
});
