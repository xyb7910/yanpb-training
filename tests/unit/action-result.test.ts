import { describe, expect, it } from "vitest";
import {
  actionError,
  actionSuccess,
  formBool,
  formValue,
  formValues,
  IDLE_ACTION_STATE,
} from "@/lib/action-result";

function buildFormData(entries: Array<[string, string]>): FormData {
  const fd = new FormData();
  for (const [key, value] of entries) fd.append(key, value);
  return fd;
}

describe("formValue", () => {
  it("返回字符串值", () => {
    const fd = buildFormData([["title", "第一周训练"]]);
    expect(formValue(fd, "title")).toBe("第一周训练");
  });

  it("保持原始空白（不做 trim）", () => {
    const fd = buildFormData([["title", "  训练  "]]);
    expect(formValue(fd, "title")).toBe("  训练  ");
  });

  it("缺失的键返回空字符串", () => {
    expect(formValue(new FormData(), "missing")).toBe("");
  });

  it("非字符串值（File/Blob）返回空字符串", () => {
    const fd = new FormData();
    fd.set("attachment", new Blob(["content"]), "a.txt");
    expect(formValue(fd, "attachment")).toBe("");
  });
});

describe("formValues", () => {
  it("收集同名键的所有值并保持顺序", () => {
    const fd = buildFormData([
      ["targets", "class-1"],
      ["targets", "class-2"],
      ["targets", "class-3"],
    ]);
    expect(formValues(fd, "targets")).toEqual(["class-1", "class-2", "class-3"]);
  });

  it("trim 每个值并过滤空值/纯空白值", () => {
    const fd = buildFormData([
      ["tags", "  dp  "],
      ["tags", ""],
      ["tags", "   "],
      ["tags", "graph"],
    ]);
    expect(formValues(fd, "tags")).toEqual(["dp", "graph"]);
  });

  it("缺失的键返回空数组", () => {
    expect(formValues(new FormData(), "tags")).toEqual([]);
  });

  it("过滤非字符串值", () => {
    const fd = new FormData();
    fd.append("files", new Blob(["x"]), "a.txt");
    fd.append("files", "plain");
    expect(formValues(fd, "files")).toEqual(["plain"]);
  });
});

describe("formBool", () => {
  it("on / true / 1 为真", () => {
    for (const value of ["on", "true", "1"]) {
      expect(formBool(buildFormData([["allowLate", value]]), "allowLate")).toBe(true);
    }
  });

  it("其他值或缺失为假", () => {
    for (const value of ["off", "false", "0", "yes", "", "ON"]) {
      expect(formBool(buildFormData([["allowLate", value]]), "allowLate")).toBe(false);
    }
    expect(formBool(new FormData(), "allowLate")).toBe(false);
  });

  it("非字符串值为假", () => {
    const fd = new FormData();
    fd.set("flag", new Blob(["on"]), "f.txt");
    expect(formBool(fd, "flag")).toBe(false);
  });
});

describe("ActionState helpers", () => {
  it("IDLE_ACTION_STATE 为 idle", () => {
    expect(IDLE_ACTION_STATE).toEqual({ status: "idle" });
  });

  it("actionSuccess 生成 success 状态", () => {
    expect(actionSuccess()).toEqual({ status: "success", message: undefined });
    expect(actionSuccess("保存成功")).toEqual({ status: "success", message: "保存成功" });
  });

  it("actionError 生成 error 状态并可带字段错误", () => {
    expect(actionError("保存失败")).toEqual({ status: "error", message: "保存失败" });
    expect(actionError("保存失败", { title: ["请填写标题"] })).toEqual({
      status: "error",
      message: "保存失败",
      fieldErrors: { title: ["请填写标题"] },
    });
  });
});
