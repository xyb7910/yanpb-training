import { Progress, cn } from "@yanpb/ui";

export type ProgressBarItem = {
  /** 左侧标签（如班级名 / 知识点名）。 */
  label: string;
  /** 当前值（与 `max` 同一量纲）。 */
  value: number;
  /** 右侧提示文案；默认显示 `value`。 */
  hint?: string;
  tone?: "primary" | "success" | "warning" | "destructive";
};

/**
 * 横向进度条列表（服务端可渲染，纯 div）。
 * 用于班级完成率、参与进度等「比例型」指标。
 */
export function ProgressBarList({
  items,
  max,
  emptyLabel = "暂无数据",
  className,
}: {
  items: ProgressBarItem[];
  /** 统一量纲上限；省略时取最大值。 */
  max?: number;
  emptyLabel?: string;
  className?: string;
}) {
  if (items.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">{emptyLabel}</p>;
  }

  const maxValue = Math.max(1, max ?? Math.max(...items.map((item) => item.value), 0));

  return (
    <ul className={cn("space-y-3", className)}>
      {items.map((item) => {
        const percent = Math.round((Math.max(0, item.value) / maxValue) * 100);
        return (
          <li key={item.label} className="space-y-1">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="truncate">{item.label}</span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {item.hint ?? item.value}
              </span>
            </div>
            <Progress
              value={percent}
              tone={item.tone ?? (percent >= 100 ? "success" : percent >= 50 ? "primary" : "warning")}
            />
          </li>
        );
      })}
    </ul>
  );
}
