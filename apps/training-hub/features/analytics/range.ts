/**
 * 训练分析的时间范围与趋势分桶工具。
 * - 页面筛选：30 / 90 天 / 全部；
 * - 趋势图：非「全部」时按近 8 周，选「全部」时按近 6 个月；
 * - 日期边界以 Asia/Shanghai 零点为准，展示统一走 `@/lib/format`。
 */

export const ANALYTICS_RANGES = ["30", "90", "all"] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

export const ANALYTICS_RANGE_LABELS: Record<AnalyticsRange, string> = {
  "30": "近 30 天",
  "90": "近 90 天",
  all: "全部时间",
};

export function parseAnalyticsRange(value: string | undefined): AnalyticsRange {
  return (ANALYTICS_RANGES as readonly string[]).includes(value ?? "") ? (value as AnalyticsRange) : "90";
}

/** 页面标题旁的时间口径说明。 */
export function analyticalFilterLabel(range: AnalyticsRange): string {
  return ANALYTICS_RANGE_LABELS[range];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

type ShanghaiDateParts = { year: string; month: string; day: string; weekdayIndex: number };

/** 以 Asia/Shanghai 时区拆出年/月/日与星期序号（周一 = 0）。 */
function shanghaiDateParts(date: Date): ShanghaiDateParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    weekdayIndex: WEEKDAY_INDEX[read("weekday")] ?? 0,
  };
}

/** 上海本地日期零点对应的 UTC 时刻。 */
function shanghaiMidnight(year: number, month: number, day: number): Date {
  const pad = (value: number) => String(value).padStart(2, "0");
  return new Date(`${year}-${pad(month)}-${pad(day)}T00:00:00+08:00`);
}

function shanghaiDateKey(date: Date): string {
  const parts = shanghaiDateParts(date);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function shiftDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

function monthStart(date: Date): Date {
  const parts = shanghaiDateParts(date);
  return shanghaiMidnight(Number(parts.year), Number(parts.month), 1);
}

function shiftMonths(date: Date, months: number): Date {
  const parts = shanghaiDateParts(date);
  const total = Number(parts.year) * 12 + (Number(parts.month) - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return shanghaiMidnight(year, month, 1);
}

/** 筛选起点（null = 不限制）。 */
export function rangeStartDate(range: AnalyticsRange, now = Date.now()): Date | null {
  if (range === "all") return null;
  return new Date(now - Number(range) * DAY_MS);
}

export type TrendBucket = {
  key: string;
  label: string;
  start: Date;
  end: Date;
};

export type TrendWindow = {
  mode: "week" | "month";
  buckets: TrendBucket[];
  /** 趋势窗口起点（早于该时间的任务不参与趋势统计）。 */
  since: Date;
};

/** 生成趋势分桶：近 8 周（周）或近 6 个月（月），最后一个是当前周/月。 */
export function buildTrendWindow(range: AnalyticsRange, now = new Date()): TrendWindow {
  if (range === "all") {
    const currentMonth = monthStart(now);
    const buckets: TrendBucket[] = [];
    for (let index = 5; index >= 0; index -= 1) {
      const start = shiftMonths(currentMonth, -index);
      const end = shiftMonths(start, 1);
      const parts = shanghaiDateParts(start);
      buckets.push({
        key: `${parts.year}-${parts.month}`,
        label: `${parts.year.slice(2)}-${parts.month}`,
        start,
        end,
      });
    }
    return { mode: "month", buckets, since: buckets[0].start };
  }

  const todayParts = shanghaiDateParts(now);
  const todayMidnight = shanghaiMidnight(Number(todayParts.year), Number(todayParts.month), Number(todayParts.day));
  const currentWeekStart = shiftDays(todayMidnight, -todayParts.weekdayIndex);
  const buckets: TrendBucket[] = [];
  for (let index = 7; index >= 0; index -= 1) {
    const start = shiftDays(currentWeekStart, -7 * index);
    const end = shiftDays(start, 7);
    const startParts = shanghaiDateParts(start);
    const endParts = shanghaiDateParts(shiftDays(end, -1));
    buckets.push({
      key: shanghaiDateKey(start),
      label: `${startParts.month}-${startParts.day}~${endParts.month}-${endParts.day}`,
      start,
      end,
    });
  }
  return { mode: "week", buckets, since: buckets[0].start };
}
