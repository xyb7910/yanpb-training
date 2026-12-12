"use client";

import { useEffect, useState } from "react";
import { Badge } from "@yanpb/ui";
import { formatDateTime, formatCountdown } from "@/lib/format";
import { CONTEST_PHASE_LABELS, type ContestWindowPhase } from "../status";

/**
 * 模拟赛倒计时（客户端组件，每秒刷新）。
 * 服务端只传 ISO 时间字符串，避免时区/序列化差异；首帧渲染占位符避免 hydration 抖动。
 */
export function ContestCountdown({
  startAt,
  dueAt,
  phase,
}: {
  startAt: string | null;
  dueAt: string | null;
  phase: ContestWindowPhase;
}) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  if (phase === "unknown") {
    return (
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">比赛时间</p>
        <p className="text-sm">未设置开始 / 结束时间</p>
      </div>
    );
  }

  if (now === null) {
    return (
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">倒计时</p>
        <p className="font-mono text-2xl font-semibold tabular-nums">--:--:--</p>
      </div>
    );
  }

  const start = startAt ? new Date(startAt).getTime() : null;
  const due = dueAt ? new Date(dueAt).getTime() : null;

  if (start !== null && now < start) {
    return (
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <p className="text-xs text-muted-foreground">距开始</p>
          <Badge variant="warning">{CONTEST_PHASE_LABELS.scheduled}</Badge>
        </div>
        <p className="font-mono text-2xl font-semibold tabular-nums">{formatCountdown((start - now) / 1000)}</p>
        <p className="text-xs text-muted-foreground">开始于 {formatDateTime(startAt)}</p>
      </div>
    );
  }

  if (due !== null && now > due) {
    return (
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <p className="text-xs text-muted-foreground">比赛状态</p>
          <Badge variant="outline">{CONTEST_PHASE_LABELS.ended}</Badge>
        </div>
        <p className="text-2xl font-semibold">已结束</p>
        <p className="text-xs text-muted-foreground">结束于 {formatDateTime(dueAt)}</p>
      </div>
    );
  }

  const remaining = due !== null ? Math.floor((due - now) / 1000) : null;
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <p className="text-xs text-muted-foreground">距结束</p>
        <Badge variant="success">{CONTEST_PHASE_LABELS.running}</Badge>
      </div>
      <p className="font-mono text-2xl font-semibold tabular-nums">
        {remaining !== null ? formatCountdown(remaining) : "不限时"}
      </p>
      <p className="text-xs text-muted-foreground">结束于 {formatDateTime(dueAt)}</p>
    </div>
  );
}
