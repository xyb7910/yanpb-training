/**
 * 亚洲/上海时间的表单互转工具（无第三方依赖，客户端/服务端均可导入）。
 * 页面展示统一走 `@/lib/format`，这里只负责 `datetime-local` ↔ ISO 的换算。
 */

export const SHANGHAI_OFFSET = "+08:00";
export const DATE_TIME_LOCAL_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/;
export const ISO_DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

/** 把 `datetime-local`（Asia/Shanghai 本地时间）转成 UTC ISO 字符串；非法输入返回 null。 */
export function shanghaiDateTimeToIso(value: string): string | null {
  if (!DATE_TIME_LOCAL_PATTERN.test(value)) return null;
  const withSeconds = value.length === 16 ? `${value}:00` : value;
  const date = new Date(`${withSeconds}${SHANGHAI_OFFSET}`);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

/** 示例表单默认值：明天 19:00（Asia/Shanghai），仅作输入框初始值，不代表已存数据。 */
export function defaultContestStartAt(): string {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const datePart = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(tomorrow);
  return `${datePart.replace(" ", "T")}T19:00`;
}
