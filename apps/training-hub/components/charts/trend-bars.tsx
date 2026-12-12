import { cn } from "@yanpb/ui";

export type TrendBucket = {
  /** 横轴标签（如 `09-01 ~ 09-07`）。 */
  label: string;
  /** 纵轴值；建议传 0–100 的百分比。 */
  value: number;
  /** 悬停/数值提示；默认显示 `value`。 */
  hint?: string;
};

/**
 * 竖向趋势柱状图（服务端可渲染，纯 div）。
 * 适用于「近 8 周 / 近 6 个月」完成率趋势。
 */
export function TrendBars({
  buckets,
  max,
  valueSuffix = "%",
  emptyLabel = "暂无趋势数据",
  className,
}: {
  buckets: TrendBucket[];
  /** 纵轴上限；默认 100（百分比口径）。 */
  max?: number;
  valueSuffix?: string;
  emptyLabel?: string;
  className?: string;
}) {
  if (buckets.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">{emptyLabel}</p>;
  }

  const maxValue = Math.max(1, max ?? 100);

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex h-40 items-end gap-1.5" role="img" aria-label="趋势柱状图">
        {buckets.map((bucket) => {
          const height = Math.max(0, Math.min(100, (bucket.value / maxValue) * 100));
          return (
            <div key={bucket.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[10px] text-muted-foreground tabular-nums">
                {Math.round(bucket.value)}
                {valueSuffix}
              </span>
              <div
                className={cn(
                  "w-full max-w-10 rounded-t-sm transition-colors",
                  height <= 0 ? "bg-muted" : "bg-gradient-to-t from-primary/70 to-primary",
                )}
                style={{ height: `${Math.max(height * 0.85, bucket.value > 0 ? 3 : 1)}%` }}
                title={`${bucket.label}：${bucket.hint ?? `${bucket.value}${valueSuffix}`}`}
              />
            </div>
          );
        })}
      </div>
      <div className="flex gap-1.5 border-t border-border pt-1.5">
        {buckets.map((bucket) => (
          <span
            key={bucket.label}
            className="min-w-0 flex-1 truncate text-center text-[10px] text-muted-foreground"
            title={bucket.label}
          >
            {bucket.label}
          </span>
        ))}
      </div>
    </div>
  );
}
