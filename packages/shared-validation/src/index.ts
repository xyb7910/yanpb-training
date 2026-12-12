import { z } from "zod";
import {
  ASSIGNMENT_TYPES,
  ITEM_TYPES,
  OJ_PLATFORM_KEYS,
  PUBLICATION_STATUSES,
  REVIEW_DECISIONS,
  SCORING_MODES,
  SCOREBOARD_VISIBILITIES,
  SELF_REPORTED_RESULTS,
  VISIBILITIES,
  type OjPlatformKey,
} from "@yanpb/shared-types";
import { parseOjProblemUrl } from "@yanpb/shared-types";

/* ----------------------------------- common ------------------------------- */

export const emailSchema = z
  .string()
  .trim()
  .min(1, "请输入邮箱")
  .max(160)
  .email("邮箱格式不正确")
  .transform((v) => v.toLowerCase());

export const passwordSchema = z
  .string()
  .min(8, "密码至少 8 位")
  .max(72, "密码过长")
  .regex(/[A-Za-z]/, "密码需包含字母")
  .regex(/[0-9]/, "密码需包含数字");

export const displayNameSchema = z.string().trim().min(2, "昵称至少 2 个字符").max(40, "昵称最多 40 个字符");

export const orgNameSchema = z.string().trim().min(2, "机构名称至少 2 个字符").max(80, "机构名称最多 80 个字符");

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "标识至少 3 个字符")
  .max(40, "标识最多 40 个字符")
  .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/, "只能使用小写字母、数字和中划线，且不能以中划线开头/结尾");

export const classCodeSchema = z
  .string()
  .trim()
  .min(1, "请填写班级短码")
  .max(20, "短码最多 20 个字符")
  .regex(/^[A-Za-z0-9_-]+$/, "短码只能包含字母、数字、下划线与中划线");

export const descriptionSchema = z.string().trim().max(2000, "描述最多 2000 个字符").optional();

export const pageSchema = z.coerce.number().int().min(1).catch(1);

export const searchQuerySchema = z.string().trim().max(120).optional().catch(undefined);

export const httpUrlSchema = z
  .string()
  .trim()
  .min(1, "请输入链接")
  .max(500)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch {
      return false;
    }
  }, "请输入合法的 http(s) 链接");

/* ----------------------------------- auth --------------------------------- */

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "请输入密码"),
  next: z.string().trim().max(300).optional(),
});

export const registerSchema = z
  .object({
    displayName: displayNameSchema,
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string().min(1, "请再次输入密码"),
    inviteCode: z.string().trim().max(64).optional(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "两次输入的密码不一致",
  });

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const updateProfileSchema = z.object({
  displayName: displayNameSchema,
  realName: z.string().trim().max(40).optional(),
  bio: z.string().trim().max(300, "简介最多 300 个字符").optional(),
  timezone: z.string().trim().max(60).optional(),
});

/* ----------------------------------- orgs --------------------------------- */

export const createOrganizationSchema = z.object({
  name: orgNameSchema,
  slug: slugSchema,
  description: descriptionSchema,
});

export const updateOrganizationSchema = createOrganizationSchema.partial({ slug: true });

export const memberRoleSchema = z.enum(["owner", "admin", "coach", "assistant", "student"]);

export const changeMemberRoleSchema = z.object({
  orgId: z.string().uuid(),
  userId: z.string().uuid(),
  role: memberRoleSchema,
});

export const createInviteSchema = z
  .object({
    orgId: z.string().uuid(),
    scope: z.enum(["org", "class"]),
    classId: z.string().uuid().optional().nullable(),
    role: z.string().trim().min(1),
    maxUses: z.coerce.number().int().min(1).max(500).default(1),
    expiresInDays: z.coerce.number().int().min(1).max(90).default(7),
  })
  .refine((v) => v.scope !== "class" || Boolean(v.classId), {
    path: ["classId"],
    message: "请选择班级",
  });

export const redeemInviteSchema = z.object({ code: z.string().trim().min(4, "请输入邀请码").max(64) });

/* --------------------------------- classes -------------------------------- */

export const createClassSchema = z.object({
  orgId: z.string().uuid(),
  name: z.string().trim().min(1, "请填写班级名称").max(60),
  code: classCodeSchema,
  description: z.string().trim().max(300).optional(),
  term: z.string().trim().max(40).optional(),
});

export const addClassMemberSchema = z.object({
  classId: z.string().uuid(),
  userId: z.string().uuid().optional(),
  email: emailSchema.optional(),
  role: z.enum(["instructor", "assistant", "student"]),
});

/* -------------------------------- problems -------------------------------- */

const ojPlatformKeySchema = z.enum(OJ_PLATFORM_KEYS);

export const problemInputSchema = z
  .object({
    platformKey: ojPlatformKeySchema,
    externalId: z.string().trim().min(1, "请填写原题编号").max(60),
    title: z.string().trim().min(1, "请填写题目名称").max(200),
    url: httpUrlSchema,
    difficultyOriginal: z.string().trim().max(40).optional(),
    difficultyInternal: z.coerce.number().int().min(1).max(10).optional(),
    competitionTags: z.array(z.string().trim().min(1).max(20)).max(10).default([]),
    summary: z.string().trim().max(1000).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.platformKey === "custom") return;
    const parsed = parseOjProblemUrl(v.url);
    if (!parsed) {
      ctx.addIssue({ code: "custom", path: ["url"], message: "该链接与所选 OJ 平台不匹配" });
      return;
    }
    if (parsed.platformKey !== v.platformKey) {
      ctx.addIssue({ code: "custom", path: ["url"], message: "该链接属于其他 OJ 平台" });
    }
  });

export const importProblemUrlsSchema = z.object({
  platformKey: ojPlatformKeySchema.optional(),
  urls: z
    .string()
    .trim()
    .min(1, "请粘贴至少一个题目链接")
    .transform((raw) =>
      raw
        .split(/[\n,;\s]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    )
    .pipe(z.array(httpUrlSchema).min(1).max(300)),
  autoCreate: z.coerce.boolean().default(true),
});

export const problemFilterSchema = z.object({
  q: searchQuerySchema,
  platform: ojPlatformKeySchema.optional().catch(undefined),
  difficulty: z.coerce.number().int().min(1).max(10).optional().catch(undefined),
  tag: z.string().trim().max(60).optional().catch(undefined),
  page: pageSchema,
});

/* ------------------------------ training sets ----------------------------- */

export const trainingSetInputSchema = z.object({
  title: z.string().trim().min(1, "请填写题单标题").max(120),
  description: z.string().trim().max(2000).optional(),
  visibility: z.enum(VISIBILITIES).default("private"),
});

export const trainingSetItemInputSchema = z.object({
  problemId: z.string().uuid(),
  sectionId: z.string().uuid().nullable().optional(),
  itemType: z.enum(ITEM_TYPES).default("required"),
  sortOrder: z.coerce.number().int().min(0),
  note: z.string().trim().max(500).optional(),
});

export const trainingSetSectionInputSchema = z.object({
  title: z.string().trim().min(1, "请填写分组名称").max(60),
  sortOrder: z.coerce.number().int().min(0),
});

export const publishVersionSchema = z.object({
  setId: z.string().uuid(),
  note: z.string().trim().max(500).optional(),
});

export const publicationInputSchema = z.object({
  setId: z.string().uuid(),
  versionId: z.string().uuid(),
  title: z.string().trim().min(1).max(120),
  summary: z.string().trim().max(500).optional(),
  category: z.string().trim().max(40).optional(),
  license: z.enum(["cc-by-nc-sa-4.0", "cc-by-4.0", "all-rights-reserved"]),
});

export const marketplaceQuerySchema = z.object({
  q: searchQuerySchema,
  category: z.string().trim().max(40).optional().catch(undefined),
  page: pageSchema,
});

export const publicationReviewSchema = z.object({
  publicationId: z.string().uuid(),
  decision: z.enum(PUBLICATION_STATUSES).refine((v) => v === "approved" || v === "rejected"),
  note: z.string().trim().max(500).optional(),
});

/* ------------------------------- assignments ------------------------------ */

export const assignmentTargetInputSchema = z
  .object({
    type: z.enum(["class", "student"]),
    classId: z.string().uuid().optional(),
    studentId: z.string().uuid().optional(),
  })
  .refine((v) => (v.type === "class" ? Boolean(v.classId) : Boolean(v.studentId)), {
    message: "请选择目标班级或学生",
  });

export const assignmentInputSchema = z
  .object({
    title: z.string().trim().min(1, "请填写任务标题").max(120),
    description: z.string().trim().max(2000).optional(),
    assignmentType: z.enum(ASSIGNMENT_TYPES),
    sourceSetId: z.string().uuid().optional(),
    sourceVersionId: z.string().uuid().optional(),
    targets: z.array(assignmentTargetInputSchema).min(1, "请至少选择一个发布对象"),
    startAt: z.string().trim().optional(),
    dueAt: z.string().trim().optional(),
    allowLate: z.coerce.boolean().default(true),
    lateUntilAt: z.string().trim().optional(),
  })
  .refine((v) => !v.startAt || !v.dueAt || new Date(v.startAt) < new Date(v.dueAt), {
    path: ["dueAt"],
    message: "截止时间必须晚于开始时间",
  })
  .refine((v) => !v.lateUntilAt || !v.dueAt || new Date(v.lateUntilAt) >= new Date(v.dueAt), {
    path: ["lateUntilAt"],
    message: "逾期截止不能早于截止时间",
  });

export const submissionInputSchema = z.object({
  assignmentId: z.string().uuid(),
  itemId: z.string().uuid(),
  url: httpUrlSchema,
  externalId: z.string().trim().max(80).optional(),
  result: z.enum(SELF_REPORTED_RESULTS),
  submittedAt: z.string().trim().optional(),
});

export const reviewInputSchema = z.object({
  submissionId: z.string().uuid(),
  decision: z.enum(REVIEW_DECISIONS),
  score: z.coerce.number().min(0).max(1000).optional(),
  comment: z.string().trim().max(1000).optional(),
});

/* --------------------------------- contests ------------------------------- */

export const contestConfigSchema = z.object({
  durationSeconds: z.coerce
    .number()
    .int()
    .min(600, "比赛时长至少 10 分钟")
    .max(86400, "比赛时长最多 24 小时"),
  scoringMode: z.enum(SCORING_MODES),
  penaltySeconds: z.coerce.number().int().min(0).max(7200).default(1200),
  scoreboardVisibility: z.enum(SCOREBOARD_VISIBILITIES).default("participants"),
  freezeSeconds: z.coerce.number().int().min(0).max(7200).default(0),
  rulesMd: z.string().trim().max(5000).optional(),
});

export const confirmContestScoreSchema = z.object({ assignmentId: z.string().uuid() });

/* -------------------------------- platform -------------------------------- */

export const organizationStatusSchema = z.object({
  orgId: z.string().uuid(),
  status: z.enum(["active", "suspended"]),
});

/* --------------------------------- helpers -------------------------------- */

export type FieldErrors = Record<string, string[]>;

export function zodFieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

export type ParseResult<T> =
  | { success: true; data: T }
  | { success: false; message: string; fieldErrors: FieldErrors };

export function parseForm<S extends z.ZodType>(
  formData: FormData,
  schema: S,
): ParseResult<z.output<S>> {
  const raw: Record<string, unknown> = {};
  for (const [key, value] of formData.entries()) {
    if (key.endsWith("[]")) {
      const clean = key.slice(0, -2);
      const list = (raw[clean] as string[] | undefined) ?? [];
      list.push(String(value));
      raw[clean] = list;
    } else if (Object.hasOwn(raw, key)) {
      const existing = raw[key];
      raw[key] = Array.isArray(existing) ? [...existing, String(value)] : [String(existing), String(value)];
    } else {
      raw[key] = String(value);
    }
  }
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { success: true, data: parsed.data };
  const fieldErrors = zodFieldErrors(parsed.error);
  const first = Object.values(fieldErrors)[0]?.[0] ?? "表单校验未通过";
  return { success: false, message: first, fieldErrors };
}

export function firstFieldError(fieldErrors: FieldErrors, fallback = "表单校验未通过"): string {
  return Object.values(fieldErrors)[0]?.[0] ?? fallback;
}

export function isOjPlatformKey(value: string): value is OjPlatformKey {
  return (OJ_PLATFORM_KEYS as readonly string[]).includes(value);
}
