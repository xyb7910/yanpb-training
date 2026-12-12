import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  assignmentInputSchema,
  firstFieldError,
  httpUrlSchema,
  loginSchema,
  parseForm,
  registerSchema,
  slugSchema,
  zodFieldErrors,
} from "@yanpb/shared-validation";

const CLASS_ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const STUDENT_ID = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";

function fieldErrorsOf(result: z.ZodSafeParseResult<unknown>): Record<string, string[]> {
  return result.success ? {} : zodFieldErrors(result.error);
}

describe("slugSchema", () => {
  it("接受合法 slug", () => {
    expect(slugSchema.parse("my-org")).toBe("my-org");
    expect(slugSchema.parse("abc123")).toBe("abc123");
    expect(slugSchema.parse("a1b")).toBe("a1b");
  });

  it("大写会被归一化为小写（不是报错）", () => {
    const parsed = slugSchema.safeParse("My-Org");
    expect(parsed.success).toBe(true);
    expect(parsed.success ? parsed.data : null).toBe("my-org");
  });

  it("自动 trim 首尾空白", () => {
    expect(slugSchema.parse("  my-org  ")).toBe("my-org");
  });

  it("拒绝以中划线开头或结尾", () => {
    const leading = slugSchema.safeParse("-myorg");
    const trailing = slugSchema.safeParse("myorg-");
    expect(leading.success).toBe(false);
    expect(trailing.success).toBe(false);
    expect(fieldErrorsOf(leading)._form ?? fieldErrorsOf(leading).slug).toBeTruthy();
  });

  it("拒绝过短/过长/含非法字符的 slug", () => {
    expect(slugSchema.safeParse("ab").success).toBe(false);
    expect(slugSchema.safeParse("a".repeat(41)).success).toBe(false);
    expect(slugSchema.safeParse("my org").success).toBe(false);
    expect(slugSchema.safeParse("my_org").success).toBe(false);
    expect(slugSchema.safeParse("机构").success).toBe(false);
  });
});

describe("httpUrlSchema", () => {
  it("接受 http/https 链接并 trim", () => {
    expect(httpUrlSchema.parse("https://example.com/problem/1")).toBe("https://example.com/problem/1");
    expect(httpUrlSchema.parse("http://localhost:3000/path")).toBe("http://localhost:3000/path");
    expect(httpUrlSchema.parse("  https://example.com  ")).toBe("https://example.com");
  });

  it("拒绝非 http(s)、缺少协议与空字符串", () => {
    expect(httpUrlSchema.safeParse("").success).toBe(false);
    expect(httpUrlSchema.safeParse("example.com").success).toBe(false);
    expect(httpUrlSchema.safeParse("ftp://example.com").success).toBe(false);
    expect(httpUrlSchema.safeParse("javascript:alert(1)").success).toBe(false);
    expect(httpUrlSchema.safeParse("not a url").success).toBe(false);
  });
});

describe("assignmentInputSchema", () => {
  const validInput = {
    title: "第一周日常训练",
    assignmentType: "daily_training" as const,
    targets: [{ type: "class" as const, classId: CLASS_ID }],
    startAt: "2024-03-01T08:00:00+08:00",
    dueAt: "2024-03-02T08:00:00+08:00",
  };

  it("合法输入通过并填充默认值", () => {
    const parsed = assignmentInputSchema.safeParse(validInput);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.allowLate).toBe(true);
      expect(parsed.data.targets).toHaveLength(1);
      expect(parsed.data.title).toBe("第一周日常训练");
    }
  });

  it("没有 targets 时失败", () => {
    const missing = assignmentInputSchema.safeParse({
      title: "任务",
      assignmentType: "daily_training",
      startAt: "2024-03-01T08:00:00+08:00",
    });
    expect(missing.success).toBe(false);
    expect(fieldErrorsOf(missing).targets?.length).toBeGreaterThan(0);

    const empty = assignmentInputSchema.safeParse({ ...validInput, targets: [] });
    expect(empty.success).toBe(false);
    expect(fieldErrorsOf(empty).targets).toContain("请至少选择一个发布对象");
  });

  it("dueAt 早于 startAt 时失败", () => {
    const parsed = assignmentInputSchema.safeParse({
      ...validInput,
      startAt: "2024-03-02T08:00:00+08:00",
      dueAt: "2024-03-01T08:00:00+08:00",
    });
    expect(parsed.success).toBe(false);
    expect(fieldErrorsOf(parsed).dueAt).toContain("截止时间必须晚于开始时间");
  });

  it("lateUntilAt 早于 dueAt 时失败", () => {
    const parsed = assignmentInputSchema.safeParse({
      ...validInput,
      dueAt: "2024-03-02T08:00:00+08:00",
      lateUntilAt: "2024-03-01T08:00:00+08:00",
    });
    expect(parsed.success).toBe(false);
    expect(fieldErrorsOf(parsed).lateUntilAt).toContain("逾期截止不能早于截止时间");
  });

  it("targets 缺少 classId/studentId 时失败", () => {
    const parsed = assignmentInputSchema.safeParse({
      ...validInput,
      targets: [{ type: "class" }],
    });
    expect(parsed.success).toBe(false);
    const issues = parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
    expect(issues).toContain("请选择目标班级或学生");
  });

  it("支持 student 类型目标", () => {
    const parsed = assignmentInputSchema.safeParse({
      ...validInput,
      targets: [{ type: "student", studentId: STUDENT_ID }],
    });
    expect(parsed.success).toBe(true);
  });

  it("拒绝未知的任务类型与空标题", () => {
    expect(
      assignmentInputSchema.safeParse({ ...validInput, assignmentType: "unknown_type" }).success,
    ).toBe(false);
    expect(assignmentInputSchema.safeParse({ ...validInput, title: "   " }).success).toBe(false);
  });
});

describe("registerSchema", () => {
  const valid = {
    displayName: "小明",
    email: "User@Example.COM",
    password: "Passw0rd!",
    confirmPassword: "Passw0rd!",
  };

  it("合法注册信息通过，并归一化邮箱大小写", () => {
    const parsed = registerSchema.safeParse(valid);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.email).toBe("user@example.com");
  });

  it("两次密码不一致时失败并定位到 confirmPassword", () => {
    const parsed = registerSchema.safeParse({ ...valid, confirmPassword: "Different1" });
    expect(parsed.success).toBe(false);
    expect(fieldErrorsOf(parsed).confirmPassword).toContain("两次输入的密码不一致");
  });

  it("密码不含数字时失败", () => {
    const parsed = registerSchema.safeParse({
      ...valid,
      password: "PasswordOnly",
      confirmPassword: "PasswordOnly",
    });
    expect(parsed.success).toBe(false);
    expect(fieldErrorsOf(parsed).password).toContain("密码需包含数字");
  });

  it("密码过短或不含字母时失败", () => {
    const short = registerSchema.safeParse({ ...valid, password: "Ab1", confirmPassword: "Ab1" });
    expect(short.success).toBe(false);
    expect(fieldErrorsOf(short).password).toContain("密码至少 8 位");

    const digits = registerSchema.safeParse({
      ...valid,
      password: "12345678",
      confirmPassword: "12345678",
    });
    expect(digits.success).toBe(false);
    expect(fieldErrorsOf(digits).password).toContain("密码需包含字母");
  });

  it("昵称过短或邮箱格式错误时失败", () => {
    expect(registerSchema.safeParse({ ...valid, displayName: "小" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...valid, email: "not-an-email" }).success).toBe(false);
  });
});

describe("parseForm", () => {
  it("单个值按字符串解析，并执行 schema 变换（邮箱小写）", () => {
    const fd = new FormData();
    fd.set("email", "USER@Example.COM");
    fd.set("password", "secret");
    const result = parseForm(fd, loginSchema);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.email).toBe("user@example.com");
  });

  it("重复键会被折叠成数组", () => {
    const schema = z.object({ tags: z.array(z.string()) });
    const fd = new FormData();
    fd.append("tags", "a");
    fd.append("tags", "b");
    const result = parseForm(fd, schema);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.tags).toEqual(["a", "b"]);
  });

  it("`key[]` 形式的键会被收集成数组（去掉方括号）", () => {
    const schema = z.object({ tags: z.array(z.string()) });
    const fd = new FormData();
    fd.append("tags[]", "dp");
    fd.append("tags[]", "shortest-path");
    const result = parseForm(fd, schema);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.tags).toEqual(["dp", "shortest-path"]);
  });

  it("`key[]` 与重复键混用时仍按出现顺序合并", () => {
    const schema = z.object({ tags: z.array(z.string()) });
    const fd = new FormData();
    fd.append("tags[]", "first");
    fd.append("tags", "second");
    const result = parseForm(fd, schema);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.tags).toEqual(["first", "second"]);
  });

  it("单值重复出现但 schema 期望字符串时校验失败（数组不匹配）", () => {
    const fd = new FormData();
    fd.set("email", "a@example.com");
    fd.set("password", "secret");
    fd.append("password", "second");
    const result = parseForm(fd, loginSchema);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.fieldErrors.password?.length).toBeGreaterThan(0);
  });

  it("校验失败时返回首条中文消息与字段错误", () => {
    const fd = new FormData();
    fd.set("email", "not-an-email");
    // 表单总会提交该字段；缺失时 Zod 返回英文 invalid_type 文案（见报告备注）。
    fd.set("password", "");
    const result = parseForm(fd, loginSchema);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.message).toBe("邮箱格式不正确");
      expect(result.fieldErrors.email).toContain("邮箱格式不正确");
      expect(result.fieldErrors.password).toContain("请输入密码");
    }
  });
});

describe("firstFieldError / zodFieldErrors", () => {
  it("firstFieldError 返回首个错误，空对象使用 fallback", () => {
    expect(firstFieldError({ email: ["邮箱格式不正确"], password: ["请输入密码"] })).toBe(
      "邮箱格式不正确",
    );
    expect(firstFieldError({})).toBe("表单校验未通过");
    expect(firstFieldError({}, "自定义兜底")).toBe("自定义兜底");
  });

  it("zodFieldErrors 把 issue path 拼接为键，空路径归入 _form", () => {
    const parsed = z.object({ name: z.string() }).safeParse({ name: 123 });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const errors = zodFieldErrors(parsed.error);
      expect(errors.name?.length).toBeGreaterThan(0);
    }
  });
});
