import { it, expect, describe } from "vitest";
import { workspaceHome, orderedMemberships, selectOrg, returnPath } from "@/lib/auth/workflow";
import { safeNextPath } from "@/features/auth/error-messages";
import { itemState } from "@/features/student/item-state";
import { shanghaiDateTimeToIso } from "@/features/contests/datetime";
import { assignmentFormSchema } from "@/features/assignments/payload";
import { parseForm } from "@yanpb/shared-validation";

describe("工作区与登录回跳", () => {
  const coach = { slug: "b", orgId: "b", role: "coach" } as const;
  const assistant = { slug: "a", orgId: "a", role: "assistant" } as const;
  it("按身份进入对应工作区", () => {
    expect(workspaceHome([], [])).toBe("/student/home");
    expect(workspaceHome([coach], [])).toBe("/coach/dashboard");
    expect(workspaceHome([assistant], [])).toBe("/coach/submissions");
    expect(workspaceHome([{ ...coach, role: "owner" }], [])).toBe("/org/b/dashboard");
    expect(workspaceHome([coach], ["platform_admin"])).toBe("/admin/dashboard");
  });
  it("只从当前成员关系选择机构，显式失效的机构不能回退", () => {
    expect(selectOrg([coach], "a")).toBeNull();
    expect(selectOrg([coach], "")).toBeNull();
    expect(selectOrg([coach])).toEqual(coach);
    expect(orderedMemberships([assistant, coach], "removed")[0]).toEqual(coach);
    expect(workspaceHome(orderedMemberships([coach, assistant], "a"), [])).toBe(
      "/coach/submissions",
    );
  });
  it("保留版本和机构，移除框架参数", () => {
    expect(
      returnPath("/coach/assignments/new", new URLSearchParams("org=b&_rsc=12&version=v")),
    ).toBe("/coach/assignments/new?org=b&version=v");
    expect(safeNextPath("/student/tasks?status=active")).toBe("/student/tasks?status=active");
  });
  it.each([
    "/login#x",
    "//outside.test",
    "/register?next=/",
    "/../login",
    "https://example.org",
    "/a\\b",
    "/a\nb",
  ])("忽略无效回跳 %s", (value) => expect(safeNextPath(value)).toBe("/workspace"));
});
describe("学生进度", () => {
  it("仅以教练结论区分部分得分与 AC", () => {
    const rows = [{ id: "a", status: "verified" }] as const;
    expect(itemState([...rows], new Map())).toBe("已验证");
    expect(itemState([...rows], new Map([["a", [{ decision: "verified_partial" }]]]))).toBe(
      "部分得分",
    );
    expect(itemState([...rows], new Map([["a", [{ decision: "verified_accepted" }]]]))).toBe(
      "已通过",
    );
  });
  it("可继续的题目与待审题目分开", () => {
    expect(itemState([], new Map())).toBe("未登记");
    expect(itemState([{ id: "a", status: "rejected" }], new Map())).toBe("需重交");
    expect(itemState([{ id: "a", status: "pending_review" }], new Map())).toBe("待审核");
  });
  it("北京时间转 UTC", () =>
    expect(shanghaiDateTimeToIso("2026-12-12T20:00")).toBe("2026-12-12T12:00:00.000Z"));
});
it("支持仅指定学生，保留多选和草稿意图", () => {
  const form = new FormData();
  form.set("title", "图论训练");
  form.set("assignment_type", "special_training");
  form.set("submit_mode", "draft");
  for (const key of ["org_id", "source_version_id", "student_ids", "student_ids"])
    form.append(key, crypto.randomUUID());
  const result = parseForm(form, assignmentFormSchema);
  expect(result.success && result.data.student_ids).toEqual(form.getAll("student_ids"));
  expect(result.success && result.data.submit_mode).toBe("draft");
  form.delete("student_ids");
  expect(parseForm(form, assignmentFormSchema).success).toBe(false);
});
