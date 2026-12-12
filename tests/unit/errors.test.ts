import { describe, expect, it } from "vitest";
import { isPostgrestError, logServerError, toUserMessage } from "@/lib/errors";

describe("isPostgrestError", () => {
  it("识别带 code + message 的对象", () => {
    expect(isPostgrestError({ code: "42501", message: "denied" })).toBe(true);
    expect(isPostgrestError({ code: "P0001", message: "自定义错误", details: null })).toBe(true);
  });

  it("拒绝 null、字符串、普通 Error 与缺少字段的对象", () => {
    expect(isPostgrestError(null)).toBe(false);
    expect(isPostgrestError(undefined)).toBe(false);
    expect(isPostgrestError("42501")).toBe(false);
    expect(isPostgrestError(new Error("boom"))).toBe(false);
    expect(isPostgrestError({ code: "42501" })).toBe(false);
    expect(isPostgrestError({ code: "42501", message: 123 })).toBe(false);
  });
});

describe("toUserMessage — 数据库错误码映射", () => {
  it("42501（RLS 拒绝）→ 没有权限", () => {
    expect(toUserMessage({ code: "42501", message: "new row violates row-level security policy" })).toBe(
      "没有权限执行该操作",
    );
  });

  it("23505（唯一约束冲突）→ 数据已存在", () => {
    expect(toUserMessage({ code: "23505", message: "duplicate key value" })).toBe(
      "数据已存在，请检查是否重复",
    );
  });

  it("23503 / 23514 / 22P02 / 42P01 映射为可读中文", () => {
    expect(toUserMessage({ code: "23503", message: "fk violation" })).toBe(
      "关联的数据不存在或已被移除",
    );
    expect(toUserMessage({ code: "23514", message: "check violation" })).toBe(
      "数据不满足约束条件",
    );
    expect(toUserMessage({ code: "22P02", message: "invalid input syntax" })).toBe(
      "数据格式不正确",
    );
    expect(toUserMessage({ code: "42P01", message: 'relation "x" does not exist' })).toBe(
      "数据表不存在，请确认数据库迁移已执行",
    );
  });

  it("P0001（RPC RAISE EXCEPTION）透出原始中文消息", () => {
    expect(toUserMessage({ code: "P0001", message: "你已被移出该班级，不能提交" })).toBe(
      "你已被移出该班级，不能提交",
    );
  });

  it("P0001 但消息为空时退回通用文案", () => {
    expect(toUserMessage({ code: "P0001", message: "" })).toBe("操作失败，请稍后重试");
  });

  it("PGRST116 已映射；其他 PGRST 错误使用可重试文案", () => {
    expect(toUserMessage({ code: "PGRST116", message: "json object requested" })).toBe(
      "未找到对应记录",
    );
    expect(toUserMessage({ code: "PGRST999", message: "unknown" })).toBe(
      "请求无法完成，请稍后重试",
    );
  });

  it("未知数据库错误码使用通用文案", () => {
    expect(toUserMessage({ code: "99999", message: "??" })).toBe("操作失败，请稍后重试");
  });
});

describe("toUserMessage — 普通错误", () => {
  it("普通 Error 透出 message", () => {
    expect(toUserMessage(new Error("网络开小差了"))).toBe("网络开小差了");
  });

  it("缺少 Supabase 环境变量时给出配置提示", () => {
    expect(toUserMessage(new Error("缺少 Supabase 环境变量：NEXT_PUBLIC_SUPABASE_URL"))).toBe(
      "平台尚未配置 Supabase 连接（缺少环境变量），请联系管理员。",
    );
  });

  it("fetch failed / ENOTFOUND 给出连接提示", () => {
    expect(toUserMessage(new Error("TypeError: fetch failed"))).toBe(
      "无法连接数据库，请检查网络或 Supabase 项目状态。",
    );
    expect(toUserMessage(new Error("getaddrinfo ENOTFOUND db.example.com"))).toBe(
      "无法连接数据库，请检查网络或 Supabase 项目状态。",
    );
  });

  it("空 message 的 Error 使用通用文案", () => {
    expect(toUserMessage(new Error(""))).toBe("操作失败，请稍后重试");
  });
});

describe("toUserMessage — 字符串与未知值", () => {
  it("字符串原样返回（含空字符串）", () => {
    expect(toUserMessage("自定义提示")).toBe("自定义提示");
    expect(toUserMessage("")).toBe("");
  });

  it("null / undefined / 数字 / 普通对象使用通用文案", () => {
    expect(toUserMessage(null)).toBe("操作失败，请稍后重试");
    expect(toUserMessage(undefined)).toBe("操作失败，请稍后重试");
    expect(toUserMessage(42)).toBe("操作失败，请稍后重试");
    expect(toUserMessage({ foo: "bar" })).toBe("操作失败，请稍后重试");
  });
});

describe("logServerError", () => {
  it("只记录错误本身，不抛出", () => {
    expect(() => logServerError("unit-test", { code: "42501", message: "denied" })).not.toThrow();
    expect(() => logServerError("unit-test", new Error("boom"))).not.toThrow();
    expect(() => logServerError("unit-test", "plain string")).not.toThrow();
  });
});
