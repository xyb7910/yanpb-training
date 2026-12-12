/**
 * 模拟赛「阶段」推导：assignment.status + start_at/due_at 三个来源合成对教练有意义的状态。
 * 注意：assignment.status 是任务生命周期（draft/published/closed/archived），
 * 而页面上的「未开始 / 进行中 / 已结束」是时间维度，两者都要展示。
 */
import type { Assignment } from "@yanpb/database-types";

export type ContestPhase = "draft" | "scheduled" | "running" | "ended" | "archived";

export const CONTEST_PHASE_LABELS: Record<ContestPhase, string> = {
  draft: "草稿",
  scheduled: "未开始",
  running: "进行中",
  ended: "已结束",
  archived: "已归档",
};

export const CONTEST_PHASE_VARIANTS: Record<
  ContestPhase,
  "default" | "secondary" | "success" | "warning" | "outline"
> = {
  draft: "secondary",
  scheduled: "warning",
  running: "success",
  ended: "outline",
  archived: "outline",
};

/** 当前时间相对比赛窗口的阶段（不含状态维度）。 */
export type ContestWindowPhase = "not_started" | "running" | "ended" | "unknown";

export function contestWindowPhase(assignment: Pick<Assignment, "start_at" | "due_at">, now = Date.now()): ContestWindowPhase {
  const start = assignment.start_at ? new Date(assignment.start_at).getTime() : null;
  const due = assignment.due_at ? new Date(assignment.due_at).getTime() : null;
  if (start === null && due === null) return "unknown";
  if (start !== null && now < start) return "not_started";
  if (due !== null && now > due) return "ended";
  return "running";
}

export function contestPhase(assignment: Assignment, now = Date.now()): ContestPhase {
  if (assignment.status === "draft") return "draft";
  if (assignment.status === "archived") return "archived";
  if (assignment.status === "closed") return "ended";

  const phase = contestWindowPhase(assignment, now);
  if (phase === "not_started") return "scheduled";
  if (phase === "ended") return "ended";
  return "running";
}

/** 计分模式的人话说明，用于列表/工作台提示。 */
export function scoringModeHint(mode: string): string {
  switch (mode) {
    case "ioi":
      return "IOI：按每题得分累计";
    case "icpc":
      return "ICPC：按通过题数排名，同题数看罚时";
    case "custom":
      return "自定义：以教练确认的外部 OJ 凭证为准";
    default:
      return "未知计分模式";
  }
}

/** 秒数 → `HH:MM:SS` 风格的时长文本（如 3 小时 = 03:00:00）。 */
export function formatContestClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = String(Math.floor(safe / 3600)).padStart(2, "0");
  const m = String(Math.floor((safe % 3600) / 60)).padStart(2, "0");
  const s = String(safe % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}
