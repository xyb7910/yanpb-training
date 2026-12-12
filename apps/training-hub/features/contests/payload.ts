/**
 * 模拟赛创建载荷契约（`training.create_assignment(p_payload jsonb)` 的 contest 变体）。
 *
 * 以迁移 `supabase/migrations/0207_rpc_create_assignment.sql` 为唯一真相（AGENTS §8）：
 * {
 *   title, description?, assignment_type: 'contest',
 *   source_training_set_id, source_version_id,
 *   start_at, due_at, allow_late, late_until_at?,
 *   targets: [{ target_type: 'class' | 'student', class_id?, student_id? }],
 *   sections?: [{ title, sort_order }],
 *   items?: [{ problem_id, section_title?, item_type, sort_order, points? }],
 *   contest: {
 *     duration_seconds, scoring_mode, penalty_seconds,
 *     scoreboard_visibility, freeze_seconds, rules_md?
 *   }
 * }
 *
 * 与 DB 的实际差异（已按迁移校正，报告给 lead）：
 * - 迁移使用 `source_training_set_id`（不是 `source_set_id`）；
 * - targets 使用 `target_type`（不是 `type`）；
 * - items 用 `section_title` 关联分组（迁移不识别 `section_index`）；
 * - `create_assignment` 不写 `contest_configs`，由前端 action 在拿到 assignment id 后补插。
 *
 * 其他约定：
 * - 时间一律 ISO 8601（UTC）；表单 `datetime-local` 按 Asia/Shanghai 解析。
 * - `items` 由「来源题单已发布版本」的 sections/items 快照生成。
 * - `due_at` 由「开始时间 + 比赛时长」推导，必须与 `contest.duration_seconds` 严格一致。
 * - 本文件是前端唯一 payload 边界：写 RPC 前必须经 `createContestPayloadSchema` 校验。
 * - 计分模式/榜单可见性/时长/罚时/冻结时长的基础规则复用
 *   `@yanpb/shared-validation` 的 `contestConfigSchema`，避免前后端两份口径。
 */
import { z } from "zod";
import { contestConfigSchema } from "@yanpb/shared-validation";
import { ITEM_TYPES, SCORING_MODES, SCOREBOARD_VISIBILITIES } from "@yanpb/shared-types";
import {
  DATE_TIME_LOCAL_PATTERN,
  ISO_DATE_TIME_PATTERN,
  shanghaiDateTimeToIso,
} from "./datetime";

export { defaultContestStartAt, shanghaiDateTimeToIso } from "./datetime";

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === "string" && value.trim() === "") return undefined;
  return value;
}

const optionalFormText = z.preprocess(
  emptyToUndefined,
  z.string().trim().max(2000, "说明最多 2000 个字符").optional(),
);

const optionalDateTimeLocal = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .trim()
    .regex(DATE_TIME_LOCAL_PATTERN, "时间格式不正确")
    .optional(),
);

const isoDateTime = z.string().trim().regex(ISO_DATE_TIME_PATTERN, "时间格式不正确");

function emptyListToArray(value: unknown): unknown {
  if (value === undefined || value === null || value === "") return [];
  return Array.isArray(value) ? value : [value];
}

const formUuidList = z.preprocess(
  emptyListToArray,
  z.array(z.string().uuid("请选择有效的目标")).max(300, "一次最多选择 300 个目标"),
);

/* -------------------------------------------------------------------------- */
/* RPC payload                                                                */
/* -------------------------------------------------------------------------- */

export const contestTargetPayloadSchema = z
  .object({
    target_type: z.enum(["class", "student"]),
    class_id: z.string().uuid().optional(),
    student_id: z.string().uuid().optional(),
  })
  .refine((value) => (value.target_type === "class" ? Boolean(value.class_id) : Boolean(value.student_id)), {
    message: "目标班级或学生缺失",
  });

export const contestSectionPayloadSchema = z.object({
  title: z.string().trim().min(1, "请填写分组名称").max(60, "分组名称最多 60 个字符"),
  sort_order: z.number().int().min(0),
});

export const contestItemPayloadSchema = z.object({
  problem_id: z.string().uuid(),
  /** DB RPC 按 section_title 匹配已插入的 assignment_sections（无分组时省略）。 */
  section_title: z.string().trim().max(60, "分组名称最多 60 个字符").optional(),
  item_type: z.enum(ITEM_TYPES),
  sort_order: z.number().int().min(0),
  points: z.number().min(0).max(1000).optional(),
});

/** `payload.contest` 子对象（snake_case，与 `training.contest_configs` 列一一对应）。 */
export const contestSettingsPayloadSchema = z.object({
  duration_seconds: z.number().int().min(600, "比赛时长至少 10 分钟").max(86400, "比赛时长最多 24 小时"),
  scoring_mode: z.enum(SCORING_MODES),
  penalty_seconds: z.number().int().min(0, "罚时不能为负数").max(7200, "罚时最多 120 分钟"),
  scoreboard_visibility: z.enum(SCOREBOARD_VISIBILITIES),
  freeze_seconds: z.number().int().min(0, "冻结时长不能为负数").max(7200, "冻结时长最多 120 分钟"),
  rules_md: z.string().trim().max(5000, "规则说明最多 5000 个字符").optional(),
});

export const createContestPayloadSchema = z
  .object({
    /** DB RPC 必填：用于租户校验与 assignments.org_id。 */
    org_id: z.string().uuid("机构信息缺失，请刷新后重试"),
    title: z.string().trim().min(1, "请填写比赛标题").max(120, "比赛标题最多 120 个字符"),
    description: z.string().trim().max(2000, "说明最多 2000 个字符").optional(),
    assignment_type: z.literal("contest"),
    source_training_set_id: z.string().uuid("来源题单无效"),
    source_version_id: z.string().uuid("来源题单版本无效"),
    start_at: isoDateTime,
    due_at: isoDateTime,
    allow_late: z.boolean(),
    late_until_at: isoDateTime.optional(),
    targets: z.array(contestTargetPayloadSchema).min(1, "请至少选择一个参赛班级").max(300),
    sections: z.array(contestSectionPayloadSchema).max(60).optional(),
    items: z.array(contestItemPayloadSchema).min(1, "来源题单没有题目，无法创建模拟赛").max(500),
    contest: contestSettingsPayloadSchema,
  })
  .superRefine((value, ctx) => {
    const start = new Date(value.start_at).getTime();
    const due = new Date(value.due_at).getTime();
    const expected = start + value.contest.duration_seconds * 1000;

    if (Number.isNaN(start) || Number.isNaN(due)) {
      ctx.addIssue({ code: "custom", path: ["start_at"], message: "开始时间格式不正确" });
      return;
    }
    if (due <= start) {
      ctx.addIssue({ code: "custom", path: ["due_at"], message: "结束时间必须晚于开始时间" });
    }
    if (Math.abs(due - expected) > 1000) {
      ctx.addIssue({ code: "custom", path: ["contest", "duration_seconds"], message: "结束时间与比赛时长不一致" });
    }
    if (value.contest.freeze_seconds > value.contest.duration_seconds) {
      ctx.addIssue({ code: "custom", path: ["contest", "freeze_seconds"], message: "榜单冻结时长不能超过比赛时长" });
    }
    if (value.late_until_at && !value.allow_late) {
      ctx.addIssue({ code: "custom", path: ["late_until_at"], message: "允许逾期后才能设置逾期截止" });
    }
    if (value.late_until_at && new Date(value.late_until_at).getTime() < due) {
      ctx.addIssue({ code: "custom", path: ["late_until_at"], message: "逾期截止不能早于比赛结束时间" });
    }
  });

export type ContestTargetPayload = z.infer<typeof contestTargetPayloadSchema>;
export type ContestSectionPayload = z.infer<typeof contestSectionPayloadSchema>;
export type ContestItemPayload = z.infer<typeof contestItemPayloadSchema>;
export type ContestSettingsPayload = z.infer<typeof contestSettingsPayloadSchema>;
export type CreateContestPayload = z.infer<typeof createContestPayloadSchema>;

/* -------------------------------------------------------------------------- */
/* 服务端表单（/coach/contests/new）                                           */
/* -------------------------------------------------------------------------- */

/**
 * 表单字段全部 snake_case，与 RPC payload 对齐，避免双层映射。
 * 比赛时长以「分钟」输入，提交时换算为 `duration_seconds`，并由开始时间推导 `due_at`。
 */
export const contestFormSchema = z
  .object({
    org_id: z.string().uuid("机构信息缺失，请刷新后重试"),
    title: z.string().trim().min(1, "请填写比赛标题").max(120, "比赛标题最多 120 个字符"),
    description: optionalFormText,
    source_version_id: z.string().uuid("请选择来源题单的已发布版本"),
    class_ids: formUuidList,
    start_at: z
      .string()
      .trim()
      .regex(DATE_TIME_LOCAL_PATTERN, "请选择比赛开始时间"),
    duration_minutes: z.coerce
      .number({ message: "比赛时长必须是数字" })
      .int("比赛时长必须是整数分钟")
      .min(10, "比赛时长至少 10 分钟")
      .max(1440, "比赛时长最多 24 小时"),
    points_per_item: z.coerce
      .number({ message: "每题分值必须是数字" })
      .min(0, "每题分值不能为负数")
      .max(1000, "每题分值最多 1000")
      .default(100),
    allow_late: z.string().optional(),
    late_until_at: optionalDateTimeLocal,
    scoring_mode: z.enum(SCORING_MODES, { message: "请选择计分模式" }).default("ioi"),
    penalty_seconds: z.coerce.number().int().min(0).max(7200).default(1200),
    scoreboard_visibility: z.enum(SCOREBOARD_VISIBILITIES, { message: "请选择榜单可见性" }).default("participants"),
    freeze_seconds: z.coerce.number().int().min(0).max(7200).default(0),
    rules_md: z.preprocess(
      emptyToUndefined,
      z.string().trim().max(5000, "规则说明最多 5000 个字符").optional(),
    ),
  })
  .superRefine((value, ctx) => {
    if (value.class_ids.length === 0) {
      ctx.addIssue({ code: "custom", path: ["class_ids"], message: "请至少选择一个参赛班级" });
    }

    const startIso = shanghaiDateTimeToIso(value.start_at);
    if (!startIso) {
      ctx.addIssue({ code: "custom", path: ["start_at"], message: "开始时间格式不正确" });
      return;
    }

    // 复用共享校验：时长/罚时/冻结时长的基础边界只维护一份。
    const settings = contestConfigSchema.safeParse({
      durationSeconds: value.duration_minutes * 60,
      scoringMode: value.scoring_mode,
      penaltySeconds: value.penalty_seconds,
      scoreboardVisibility: value.scoreboard_visibility,
      freezeSeconds: value.freeze_seconds,
      rulesMd: value.rules_md,
    });
    if (!settings.success) {
      for (const issue of settings.error.issues) {
        ctx.addIssue({ code: "custom", path: issue.path.length > 0 ? issue.path : ["_form"], message: issue.message });
      }
      return;
    }

    if (value.freeze_seconds > value.duration_minutes * 60) {
      ctx.addIssue({ code: "custom", path: ["freeze_seconds"], message: "榜单冻结时长不能超过比赛时长" });
    }

    const allowLate = value.allow_late === "on" || value.allow_late === "true" || value.allow_late === "1";
    if (value.late_until_at && !allowLate) {
      ctx.addIssue({ code: "custom", path: ["late_until_at"], message: "勾选「允许赛后补交」后才能设置补交截止" });
    }
    if (value.late_until_at) {
      const lateUntil = shanghaiDateTimeToIso(value.late_until_at);
      const due = new Date(startIso).getTime() + value.duration_minutes * 60 * 1000;
      if (!lateUntil) {
        ctx.addIssue({ code: "custom", path: ["late_until_at"], message: "补交截止时间格式不正确" });
      } else if (new Date(lateUntil).getTime() < due) {
        ctx.addIssue({ code: "custom", path: ["late_until_at"], message: "补交截止不能早于比赛结束时间" });
      }
    }
  });

export type ContestFormValues = z.output<typeof contestFormSchema>;

/** 来源题单已发布版本的快照（由 action 读取 sections/items 后传入）。 */
export type ContestSourceSnapshot = {
  set_id: string;
  version_id: string;
  set_title: string;
  version_no: number;
  sections: ContestSectionPayload[];
  items: ContestItemPayload[];
};

/**
 * 表单值 + 来源快照 → `create_assignment` 的 contest payload。
 * - `due_at = start_at + duration_seconds`；
 * - `items[].points` 统一取表单「每题分值」，供 IOI 计分与复盘使用。
 */
export function buildContestPayload(form: ContestFormValues, source: ContestSourceSnapshot): CreateContestPayload {
  const startAt = shanghaiDateTimeToIso(form.start_at);
  if (!startAt) {
    throw new Error("开始时间格式不正确");
  }

  const durationSeconds = form.duration_minutes * 60;
  const dueAt = new Date(new Date(startAt).getTime() + durationSeconds * 1000).toISOString();
  const allowLate = form.allow_late === "on" || form.allow_late === "true" || form.allow_late === "1";
  const lateUntilAt = allowLate && form.late_until_at ? shanghaiDateTimeToIso(form.late_until_at) : null;

  // 基础边界复用共享 schema（failure 会抛 ZodError，由 action 映射为中文错误）。
  const settings = contestConfigSchema.parse({
    durationSeconds,
    scoringMode: form.scoring_mode,
    penaltySeconds: form.penalty_seconds,
    scoreboardVisibility: form.scoreboard_visibility,
    freezeSeconds: form.freeze_seconds,
    rulesMd: form.rules_md,
  });

  const items: ContestItemPayload[] = source.items.map((item) => ({
    ...item,
    points: form.points_per_item,
  }));

  const payload: CreateContestPayload = {
    org_id: form.org_id,
    title: form.title,
    assignment_type: "contest",
    source_training_set_id: source.set_id,
    source_version_id: source.version_id,
    start_at: startAt,
    due_at: dueAt,
    allow_late: allowLate,
    targets: form.class_ids.map((classId) => ({ target_type: "class" as const, class_id: classId })),
    items,
    contest: {
      duration_seconds: settings.durationSeconds,
      scoring_mode: settings.scoringMode,
      penalty_seconds: settings.penaltySeconds,
      scoreboard_visibility: settings.scoreboardVisibility,
      freeze_seconds: settings.freezeSeconds,
      ...(settings.rulesMd ? { rules_md: settings.rulesMd } : {}),
    },
  };

  if (form.description) payload.description = form.description;
  if (source.sections.length > 0) payload.sections = source.sections;
  if (lateUntilAt) payload.late_until_at = lateUntilAt;

  return createContestPayloadSchema.parse(payload);
}
