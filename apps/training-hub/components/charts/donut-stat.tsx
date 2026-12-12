import type { ReactNode } from "react";
import { cn } from "@yanpb/ui";

const TONE_CLASS = {
  primary: "text-primary",
  success: "text-success",
  warning: "text-warning",
  destructive: "text-destructive",
} as const;

/**
 * 环形占比图（SVG，服务端可渲染）。
 * 用于「整体完成率 / 参赛进度 / 榜单确认进度」等单一比例指标。
 */
export function DonutStat({
  percent,
  label,
  caption,
  tone = "primary",
  size = 104,
  className,
}: {
  /** 0–100 的百分比。 */
  percent: number;
  /** 环中心主文案；缺省显示百分比。 */
  label?: ReactNode;
  /** 环下方说明文案。 */
  caption?: string;
  tone?: keyof typeof TONE_CLASS;
  size?: number;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const dash = (clamped / 100) * circumference;

  return (
    <div className={cn("flex flex-col items-center gap-1.5", className)}>
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        role="img"
        aria-label={`${caption ?? "占比"}：${Math.round(clamped)}%`}
        className="text-foreground"
      >
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="10"
          className="text-muted opacity-60"
        />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${Math.max(circumference - dash, 0)}`}
          transform="rotate(-90 50 50)"
          className={cn("transition-all", TONE_CLASS[tone])}
        />
        <text
          x="50"
          y="50"
          textAnchor="middle"
          dominantBaseline="central"
          style={{ fill: "currentColor" }}
          fontSize="18"
          fontWeight="600"
        >
          {label ?? `${Math.round(clamped)}%`}
        </text>
      </svg>
      {caption ? <p className="text-xs text-muted-foreground">{caption}</p> : null}
    </div>
  );
}
