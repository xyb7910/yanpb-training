import { cn } from "./lib/cn";

export type BarDatum = { label: string; value: number; hint?: string };

export function BarChart({
  data,
  max,
  className,
  emptyLabel = "暂无数据",
}: {
  data: BarDatum[];
  max?: number;
  className?: string;
  emptyLabel?: string;
}) {
  const maxValue = Math.max(1, max ?? Math.max(...data.map((d) => d.value), 0));

  if (data.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">{emptyLabel}</p>;
  }

  return (
    <div className={cn("space-y-2.5", className)}>
      {data.map((item) => {
        const width = Math.round((Math.max(0, item.value) / maxValue) * 100);
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="truncate text-muted-foreground">{item.label}</span>
              <span className="shrink-0 font-medium tabular-nums">{item.hint ?? item.value}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary to-accent"
                style={{ width: `${width}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
