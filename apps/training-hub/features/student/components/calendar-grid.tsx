import Link from "next/link";
import { cn } from "@yanpb/ui";
import type { CalendarTaskMark } from "../queries";
import type { CalendarCell } from "../utils";

const WEEKDAY_LABELS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

/** 手写月历网格（7 列，周一开头）；仅服务端渲染，无第三方日历依赖。 */
export function CalendarGrid({
  cells,
  dueByDay,
  completedByDay,
}: {
  cells: CalendarCell[];
  dueByDay: Map<string, CalendarTaskMark[]>;
  completedByDay: Map<string, CalendarTaskMark[]>;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
      <div className="grid grid-cols-7 border-b border-border bg-muted/60">
        {WEEKDAY_LABELS.map((label) => (
          <div
            key={label}
            className="px-2 py-2 text-center text-xs font-medium text-muted-foreground"
          >
            {label}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((cell) => {
          const due = dueByDay.get(cell.key) ?? [];
          const completed = completedByDay.get(cell.key) ?? [];
          const dueIds = new Set(due.map((mark) => mark.assignmentId));
          const onlyCompleted = completed.filter((mark) => !dueIds.has(mark.assignmentId));
          return (
            <div
              key={cell.key}
              className={cn(
                "min-h-28 space-y-1 border-r border-b border-border p-1.5",
                !cell.inMonth && "bg-muted/30 text-muted-foreground/60",
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={cn(
                    "inline-flex size-6 items-center justify-center rounded-full text-xs tabular-nums",
                    cell.isToday && "bg-primary font-medium text-primary-foreground",
                  )}
                >
                  {cell.day}
                </span>
                {due.length + onlyCompleted.length > 0 ? (
                  <span className="text-[10px] text-muted-foreground">
                    {due.length + onlyCompleted.length} 项
                  </span>
                ) : null}
              </div>
              <div className="space-y-1">
                {due.map((mark) => (
                  <Link
                    key={`due-${mark.assignmentId}`}
                    href={`/student/tasks/${mark.assignmentId}`}
                    title={`截止：${mark.title}（已验证 ${mark.itemsAccepted}/${mark.itemsTotal} 题）`}
                    className={cn(
                      "block truncate rounded px-1 py-0.5 text-[11px] transition-colors",
                      mark.done
                        ? "bg-success/15 text-success hover:bg-success/25"
                        : "bg-warning/15 text-warning hover:bg-warning/25",
                    )}
                  >
                    截止 · {mark.title}
                  </Link>
                ))}
                {onlyCompleted.map((mark) => (
                  <Link
                    key={`done-${mark.assignmentId}`}
                    href={`/student/tasks/${mark.assignmentId}`}
                    title={`已完成：${mark.title}（已验证 ${mark.itemsAccepted}/${mark.itemsTotal} 题）`}
                    className="block truncate rounded bg-success/15 px-1 py-0.5 text-[11px] text-success transition-colors hover:bg-success/25"
                  >
                    ✓ {mark.title}
                  </Link>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
