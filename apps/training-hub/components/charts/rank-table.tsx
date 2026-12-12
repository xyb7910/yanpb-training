import type { ReactNode } from "react";
import { cn } from "@yanpb/ui";

export type RankRow = {
  /** 稳定 key；缺省用顺序下标。 */
  id?: string;
  rank?: number;
  label: string;
  /** 主数值（分数 / 完成数等）。 */
  value: ReactNode;
  /** 次数值（罚时 / 完成率等）。 */
  detail?: ReactNode;
  /** 可选进度百分比 0–100，渲染为细进度条。 */
  percent?: number;
};

/**
 * 排行榜 / 完成度榜单（服务端可渲染，纯 div）。
 * 仅用语义色：前三名使用 `text-warning` / `text-primary` / `text-muted-foreground` 区分。
 */
export function RankTable({
  rows,
  valueLabel = "数值",
  detailLabel,
  emptyLabel = "暂无排行数据",
  className,
}: {
  rows: RankRow[];
  valueLabel?: string;
  detailLabel?: string;
  emptyLabel?: string;
  className?: string;
}) {
  if (rows.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">{emptyLabel}</p>;
  }

  return (
    <div className={cn("overflow-x-auto", className)}>
      <div className="min-w-full text-sm">
        <div className="grid grid-cols-[2.5rem_minmax(0,1fr)_5rem_5rem] items-center gap-2 border-b border-border px-2 py-2 text-xs text-muted-foreground">
          <span>排名</span>
          <span>名称</span>
          <span className="text-right">{valueLabel}</span>
          <span className="text-right">{detailLabel ?? ""}</span>
        </div>
        <ul>
          {rows.map((row, index) => {
            const rank = row.rank ?? index + 1;
            const rankClass =
              rank === 1
                ? "border-warning/40 bg-warning/15 text-warning"
                : rank === 2
                  ? "border-border bg-muted text-foreground"
                  : rank === 3
                    ? "border-primary/30 bg-primary/10 text-primary"
                    : "border-border bg-transparent text-muted-foreground";
            return (
              <li
                key={row.id ?? `${row.label}-${rank}`}
                className="grid grid-cols-[2.5rem_minmax(0,1fr)_5rem_5rem] items-center gap-2 border-b border-border/60 px-2 py-2 last:border-0"
              >
                <span
                  className={cn(
                    "inline-flex size-6 items-center justify-center rounded-md border text-xs font-medium tabular-nums",
                    rankClass,
                  )}
                >
                  {rank}
                </span>
                <div className="min-w-0 space-y-1">
                  <p className="truncate">{row.label}</p>
                  {typeof row.percent === "number" ? (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          row.percent >= 100 ? "bg-success" : row.percent >= 50 ? "bg-primary" : "bg-warning",
                        )}
                        style={{ width: `${Math.max(0, Math.min(100, row.percent))}%` }}
                      />
                    </div>
                  ) : null}
                </div>
                <span className="text-right font-medium tabular-nums">{row.value}</span>
                <span className="text-right text-xs text-muted-foreground tabular-nums">{row.detail ?? "—"}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
