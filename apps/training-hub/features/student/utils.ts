/**
 * 学生端纯函数工具：上海时区日期计算、任务状态推导、筛选参数解析。
 * 仅依赖类型包，无数据库访问，便于在 RSC / 客户端组件之间复用。
 */

import type { AssignmentRecipientRow, AssignmentRow } from "@yanpb/database-types";
import type { RecipientStatusName } from "@yanpb/shared-types";

/** 上海为固定 UTC+8（无夏令时），因此可直接用固定偏移做时区换算。 */
export const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MONTH_KEY_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

export type ShanghaiDateParts = { year: number; month: number; day: number };

/** 取某个时间点在 Asia/Shanghai 下的年月日。 */
export function shanghaiParts(date: Date): ShanghaiDateParts {
  const local = new Date(date.getTime() + SHANGHAI_OFFSET_MS);
  return { year: local.getUTCFullYear(), month: local.getUTCMonth() + 1, day: local.getUTCDate() };
}

/** 上海本地时间某天 00:00 对应的真实 UTC 时间点。 */
export function shanghaiMidnight(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day) - SHANGHAI_OFFSET_MS);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

export function startOfShanghaiDay(date: Date): Date {
  const parts = shanghaiParts(date);
  return shanghaiMidnight(parts.year, parts.month, parts.day);
}

/** 本周一 00:00（上海时区）。 */
export function startOfShanghaiWeek(date: Date): Date {
  const parts = shanghaiParts(date);
  const local = new Date(date.getTime() + SHANGHAI_OFFSET_MS);
  const weekday = local.getUTCDay(); // 0 = 周日
  const daysSinceMonday = (weekday + 6) % 7;
  return addDays(shanghaiMidnight(parts.year, parts.month, parts.day), -daysSinceMonday);
}

/** `YYYY-MM-DD`（上海时区）。 */
export function shanghaiDayKey(date: Date): string {
  const parts = shanghaiParts(date);
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

/** `YYYY-MM`（上海时区）。 */
export function shanghaiMonthKey(date: Date): string {
  const parts = shanghaiParts(date);
  return `${parts.year}-${pad2(parts.month)}`;
}

export function monthKey(year: number, month: number): string {
  return `${year}-${pad2(month)}`;
}

/** 解析 `?month=YYYY-MM`，非法值回退到当前月（上海时区）。 */
export function parseMonthParam(value: string | string[] | undefined): { year: number; month: number } {
  const raw = Array.isArray(value) ? value[0] : value;
  const matched = raw ? MONTH_KEY_PATTERN.exec(raw) : null;
  if (matched?.[1] && matched[2]) {
    return { year: Number(matched[1]), month: Number(matched[2]) };
  }
  const now = shanghaiParts(new Date());
  return { year: now.year, month: now.month };
}

export function parseMonthKey(key: string): { year: number; month: number } | null {
  const matched = MONTH_KEY_PATTERN.exec(key);
  if (!matched?.[1] || !matched[2]) return null;
  return { year: Number(matched[1]), month: Number(matched[2]) };
}

export function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const total = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = (total % 12) + 1;
  return { year: nextYear, month: nextMonth };
}

/** 最近 n 个月（含当前月）的 `YYYY-MM` 列表，升序。 */
export function lastMonthKeys(count: number): string[] {
  const now = shanghaiParts(new Date());
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const point = addMonths(now.year, now.month, -i);
    keys.push(monthKey(point.year, point.month));
  }
  return keys;
}

/** `2026-07` → `7 月` */
export function monthLabelFromKey(key: string): string {
  const parsed = parseMonthKey(key);
  return parsed ? `${parsed.month} 月` : key;
}

export function formatMonthTitle(year: number, month: number): string {
  return `${year} 年 ${month} 月`;
}

/** 当月 [start, end) 边界（上海时区）。 */
export function monthBounds(year: number, month: number): { start: Date; end: Date } {
  const next = addMonths(year, month, 1);
  return { start: shanghaiMidnight(year, month, 1), end: shanghaiMidnight(next.year, next.month, 1) };
}

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

/** 校验日期字符串（`YYYY-MM-DD`）。 */
export function isDayKey(value: string): boolean {
  return DATE_KEY_PATTERN.test(value);
}

export type CalendarCell = {
  key: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
  date: Date;
};

/** 生成 7 列（周一开头）的月历网格。 */
export function buildCalendarCells(year: number, month: number, now: Date = new Date()): CalendarCell[] {
  const first = shanghaiMidnight(year, month, 1);
  const firstWeekday = new Date(first.getTime() + SHANGHAI_OFFSET_MS).getUTCDay();
  const leading = (firstWeekday + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const totalCells = Math.ceil((leading + daysInMonth) / 7) * 7;
  const todayKey = shanghaiDayKey(now);
  const cells: CalendarCell[] = [];
  for (let index = 0; index < totalCells; index += 1) {
    const date = addDays(first, index - leading);
    const parts = shanghaiParts(date);
    const key = shanghaiDayKey(date);
    cells.push({
      key,
      day: parts.day,
      inMonth: parts.month === month && parts.year === year,
      isToday: key === todayKey,
      date,
    });
  }
  return cells;
}

/* ------------------------------- 任务状态 -------------------------------- */

export type TaskStatusFilter = "all" | "in_progress" | "completed" | "overdue";

export const TASK_STATUS_FILTERS: readonly TaskStatusFilter[] = ["all", "in_progress", "completed", "overdue"];

export const TASK_STATUS_FILTER_LABELS: Record<TaskStatusFilter, string> = {
  all: "全部",
  in_progress: "进行中",
  completed: "已完成",
  overdue: "已逾期",
};

export function parseTaskStatusFilter(value: string | string[] | undefined): TaskStatusFilter {
  const raw = Array.isArray(value) ? value[0] : value;
  return TASK_STATUS_FILTERS.find((item) => item === raw) ?? "all";
}

export type SubmissionStatusFilter = "all" | "pending_review" | "verified" | "rejected";

export const SUBMISSION_STATUS_FILTERS: readonly SubmissionStatusFilter[] = [
  "all",
  "pending_review",
  "verified",
  "rejected",
];

export const SUBMISSION_STATUS_FILTER_LABELS: Record<SubmissionStatusFilter, string> = {
  all: "全部",
  pending_review: "待审核",
  verified: "已验证",
  rejected: "未通过",
};

export function parseSubmissionStatusFilter(value: string | string[] | undefined): SubmissionStatusFilter {
  const raw = Array.isArray(value) ? value[0] : value;
  return SUBMISSION_STATUS_FILTERS.find((item) => item === raw) ?? "all";
}

/**
 * 展示用状态：已完成的保持完成；未完成且超过截止时间视为逾期。
 * 数据库 `assignment_recipients.status` 由系统维护，这里只做展示推导。
 */
export function effectiveRecipientStatus(
  recipient: Pick<AssignmentRecipientRow, "status">,
  assignment: Pick<AssignmentRow, "due_at"> | null,
  now: Date = new Date(),
): RecipientStatusName {
  if (recipient.status === "completed" || recipient.status === "exempt" || recipient.status === "overdue") {
    return recipient.status;
  }
  if (assignment?.due_at) {
    const due = new Date(assignment.due_at).getTime();
    if (!Number.isNaN(due) && due < now.getTime()) return "overdue";
  }
  return recipient.status;
}

export type SubmissionAvailability = { allowed: boolean; reason: string | null };

/** 根据任务状态/时间判断是否还允许登记提交（最终由 RPC 再次校验）。 */
export function getSubmissionAvailability(assignment: AssignmentRow, now: Date = new Date()): SubmissionAvailability {
  if (assignment.status === "draft") return { allowed: false, reason: "任务尚未发布，暂时不能登记提交。" };
  if (assignment.status === "closed") return { allowed: false, reason: "任务已结束，无法继续登记提交。" };
  if (assignment.status === "archived") return { allowed: false, reason: "任务已归档，无法继续登记提交。" };

  if (assignment.start_at) {
    const start = new Date(assignment.start_at).getTime();
    if (!Number.isNaN(start) && start > now.getTime()) {
      return { allowed: false, reason: "任务尚未开始，请在开始时间后再登记提交。" };
    }
  }

  if (assignment.due_at) {
    const due = new Date(assignment.due_at).getTime();
    if (!Number.isNaN(due) && due < now.getTime()) {
      if (!assignment.allow_late) {
        return { allowed: false, reason: "任务已过截止时间且不允许逾期提交。" };
      }
      if (assignment.late_until_at) {
        const lateUntil = new Date(assignment.late_until_at).getTime();
        if (!Number.isNaN(lateUntil) && lateUntil < now.getTime()) {
          return { allowed: false, reason: "已超过逾期补交截止时间，无法继续登记提交。" };
        }
      }
    }
  }

  return { allowed: true, reason: null };
}
