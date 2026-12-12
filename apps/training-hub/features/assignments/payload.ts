/**
 * `training.create_assignment(p_payload jsonb)` 的载荷契约。
 *
 * 唯一真相：`supabase/migrations/0207_rpc_create_assignment.sql`（DB 契约）：
 * {
 *   org_id: uuid,                       // 必填
 *   title: text,                        // 必填
 *   description?: text,
 *   assignment_type: 'daily_training' | 'special_training' | 'intensive_training' | 'contest',
 *   source_training_set_id?: uuid,
 *   source_version_id?: uuid,           // 缺省取题单 latest_version_id
 *   start_at?: timestamptz, due_at?: timestamptz,
 *   allow_late: boolean, late_until_at?: timestamptz,
 *   targets: [ { target_type: 'class', class_id } | { target_type: 'student', student_id } ],
 *   sections?: [ { title, sort_order } ],
 *   items?: [ { problem_id, section_title?, item_type, sort_order, points? } ],
 *   idempotency_key?: text
 * }
 *
 * 注意（与任务描述的差异）：
 * - RPC 的 target 字段名是 `target_type`（不是 `type`）；
 * - 来源题单键是 `source_training_set_id`（不是 `source_set_id`）；
 * - items 用 `section_title` 关联分组（不是 sections 下标）；
 * - Payload 必须带 `org_id`；
 * - 当未传 items 且传了 source_version_id 时，RPC 会自行从来源版本复制 sections/items；
 *   未传 items 且无来源版本则 RPC 报错「任务至少需要一道题目」，因此创建向导强制选择题单版本。
 */
import { z } from "zod";
import { ASSIGNMENT_TYPES, ITEM_TYPES } from "@yanpb/shared-types";

/** `datetime-local` 输入（如 2026-09-01T18:30）的本地时区（与 lib/format.ts 保持一致）。 */
const SHANGHAI_OFFSET = "+08:00";
const DATE_TIME_LOCAL_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/;
const ISO_DATE_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === "string" && value.trim() === "") return undefined;
  return value;
}

/** 表单空字符串 → undefined；其余 trim。 */
const optionalFormText = z.preprocess(
  emptyToUndefined,
  z.string().trim().max(2000, "最多 2000 个字符").optional(),
);

const optionalDateTimeLocal = z.preprocess(
  emptyToUndefined,
  z.string().trim().regex(DATE_TIME_LOCAL_PATTERN, "时间格式不正确").optional(),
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

/**
 * 把 `datetime-local`（Asia/Shanghai 本地时间）转成 UTC ISO 字符串。
 * 非法输入返回 null，交由 Zod 报错。
 */
export function shanghaiDateTimeToIso(value: string): string | null {
  if (!DATE_TIME_LOCAL_PATTERN.test(value)) return null;
  const withSeconds = value.length === 16 ? `${value}:00` : value;
  const date = new Date(`${withSeconds}${SHANGHAI_OFFSET}`);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

/* -------------------------------------------------------------------------- */
/* RPC payload                                                                */
/* -------------------------------------------------------------------------- */

export const assignmentTargetPayloadSchema = z
  .object({
    target_type: z.enum(["class", "student"]),
    class_id: z.string().uuid().optional(),
    student_id: z.string().uuid().optional(),
  })
  .refine(
    (value) =>
      value.target_type === "class" ? Boolean(value.class_id) : Boolean(value.student_id),
    { message: "目标班级或学生缺失" },
  );

export const assignmentSectionPayloadSchema = z.object({
  title: z.string().trim().min(1, "请填写分组名称").max(60, "分组名称最多 60 个字符"),
  sort_order: z.number().int().min(0),
});

export const assignmentItemPayloadSchema = z.object({
  problem_id: z.string().uuid(),
  section_title: z.string().trim().max(60).optional(),
  item_type: z.enum(ITEM_TYPES),
  sort_order: z.number().int().min(0),
  points: z.number().min(0).max(1000).optional(),
});

export const createAssignmentPayloadSchema = z.object({
  org_id: z.string().uuid("机构信息缺失，请刷新后重试"),
  title: z.string().trim().min(1, "请填写任务标题").max(120, "任务标题最多 120 个字符"),
  description: z.string().trim().max(2000, "描述最多 2000 个字符").optional(),
  assignment_type: z.enum(ASSIGNMENT_TYPES),
  source_training_set_id: z.string().uuid().optional(),
  source_version_id: z.string().uuid().optional(),
  start_at: isoDateTime.optional(),
  due_at: isoDateTime.optional(),
  allow_late: z.boolean(),
  late_until_at: isoDateTime.optional(),
  targets: z.array(assignmentTargetPayloadSchema).min(1, "请至少选择一个发布对象").max(300),
  sections: z.array(assignmentSectionPayloadSchema).max(60).optional(),
  items: z.array(assignmentItemPayloadSchema).max(500).optional(),
  idempotency_key: z.string().trim().min(1).max(80).optional(),
});

export type CreateAssignmentPayload = z.infer<typeof createAssignmentPayloadSchema>;
export type AssignmentTargetPayload = z.infer<typeof assignmentTargetPayloadSchema>;
export type AssignmentSectionPayload = z.infer<typeof assignmentSectionPayloadSchema>;
export type AssignmentItemPayload = z.infer<typeof assignmentItemPayloadSchema>;

/* -------------------------------------------------------------------------- */
/* 服务端表单（/coach/assignments/new）                                        */
/* -------------------------------------------------------------------------- */

/**
 * 表单字段使用 snake_case，与 RPC payload 对齐，避免双层映射。
 * 多选班级/学生用同名的多个 checkbox（`class_ids` / `student_ids`），
 * parseForm 会把重复键聚合成数组；只选一个时由 preprocess 包成数组。
 */
export const assignmentFormSchema = z
  .object({
    org_id: z.string().uuid("机构信息缺失，请刷新后重试"),
    title: z.string().trim().min(1, "请填写任务标题").max(120, "任务标题最多 120 个字符"),
    description: optionalFormText,
    assignment_type: z.enum(ASSIGNMENT_TYPES, { message: "请选择任务类型" }),
    source_version_id: z.preprocess(
      emptyToUndefined,
      z.string({ message: "请选择题单来源版本" }).uuid("来源题单版本无效"),
    ),
    class_ids: formUuidList,
    student_ids: formUuidList,
    start_at: optionalDateTimeLocal,
    due_at: optionalDateTimeLocal,
    allow_late: z.string().optional(),
    late_until_at: optionalDateTimeLocal,
    submit_mode: z.enum(["publish", "draft"]).default("publish"),
    idempotency_key: z.preprocess(emptyToUndefined, z.string().trim().max(80).optional()),
  })
  .superRefine((value, ctx) => {
    if (value.class_ids.length + value.student_ids.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["_form"],
        message: "请至少选择一个发布班级或指定学生",
      });
    }

    const start = value.start_at ? shanghaiDateTimeToIso(value.start_at) : null;
    const due = value.due_at ? shanghaiDateTimeToIso(value.due_at) : null;
    const lateUntil = value.late_until_at ? shanghaiDateTimeToIso(value.late_until_at) : null;

    if (start && due && new Date(start).getTime() >= new Date(due).getTime()) {
      ctx.addIssue({ code: "custom", path: ["due_at"], message: "截止时间必须晚于开始时间" });
    }
    if (lateUntil && due && new Date(lateUntil).getTime() < new Date(due).getTime()) {
      ctx.addIssue({
        code: "custom",
        path: ["late_until_at"],
        message: "逾期截止不能早于截止时间",
      });
    }
    if (lateUntil && !value.allow_late) {
      ctx.addIssue({
        code: "custom",
        path: ["late_until_at"],
        message: "允许逾期后才能设置逾期截止",
      });
    }
  });

export type AssignmentFormValues = z.output<typeof assignmentFormSchema>;

/** 来源题单版本引用（由 action 校验所属机构后传入，RPC 会从该版本复制 sections/items）。 */
export type AssignmentSourceVersionRef = {
  set_id: string;
  version_id: string;
};

/** 表单值 + 来源版本 → RPC payload。 */
export function buildCreateAssignmentPayload(
  form: AssignmentFormValues,
  source: AssignmentSourceVersionRef,
): CreateAssignmentPayload {
  const targets: AssignmentTargetPayload[] = [
    ...form.class_ids.map((classId) => ({ target_type: "class" as const, class_id: classId })),
    ...form.student_ids.map((studentId) => ({
      target_type: "student" as const,
      student_id: studentId,
    })),
  ];

  const startAt = form.start_at ? shanghaiDateTimeToIso(form.start_at) : null;
  const dueAt = form.due_at ? shanghaiDateTimeToIso(form.due_at) : null;
  const lateUntilAt = form.late_until_at ? shanghaiDateTimeToIso(form.late_until_at) : null;

  const payload: CreateAssignmentPayload = {
    org_id: form.org_id,
    title: form.title,
    assignment_type: form.assignment_type,
    allow_late: form.allow_late === "on" || form.allow_late === "true" || form.allow_late === "1",
    source_training_set_id: source.set_id,
    source_version_id: source.version_id,
    targets,
  };

  if (form.description) payload.description = form.description;
  if (startAt) payload.start_at = startAt;
  if (dueAt) payload.due_at = dueAt;
  if (lateUntilAt) payload.late_until_at = lateUntilAt;
  if (form.idempotency_key) payload.idempotency_key = form.idempotency_key;

  return createAssignmentPayloadSchema.parse(payload);
}
