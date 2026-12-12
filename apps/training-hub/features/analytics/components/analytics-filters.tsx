import Link from "next/link";
import type { ClassRow } from "@yanpb/database-types";
import { Button, cn } from "@yanpb/ui";
import { buildQueryString } from "../org-context";
import { ANALYTICS_RANGES, ANALYTICS_RANGE_LABELS, type AnalyticsRange } from "../range";

const nativeSelectClass =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * 分析页筛选（服务端渲染）：
 * - 时间范围用链接组（30 / 90 天 / 全部）；
 * - 班级用 GET 表单（无需客户端状态，刷新后保持 URL 状态）。
 */
export function AnalyticsFilters({
  orgId,
  classId,
  range,
  classes,
}: {
  orgId: string;
  classId?: string;
  range: AnalyticsRange;
  classes: ClassRow[];
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">时间范围</p>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="时间范围">
          {ANALYTICS_RANGES.map((value) => {
            const active = value === range;
            return (
              <Link
                key={value}
                href={`/coach/analytics${buildQueryString({ org: orgId, class: classId, range: value })}`}
                role="tab"
                aria-selected={active}
                className={cn(
                  "rounded-md border px-2.5 py-1 text-xs transition-colors",
                  active
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {ANALYTICS_RANGE_LABELS[value]}
              </Link>
            );
          })}
        </div>
      </div>

      <form method="get" action="/coach/analytics" className="flex items-end gap-2">
        <input type="hidden" name="org" value={orgId} />
        <input type="hidden" name="range" value={range} />
        <div className="w-48 space-y-1">
          <label htmlFor="analytics-class" className="text-xs text-muted-foreground">
            班级筛选
          </label>
          <select id="analytics-class" name="class" defaultValue={classId ?? ""} className={nativeSelectClass}>
            <option value="">全部班级</option>
            {classes.map((classRow) => (
              <option key={classRow.id} value={classRow.id}>
                {classRow.name}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="outline" size="sm">
          应用
        </Button>
      </form>
    </div>
  );
}
