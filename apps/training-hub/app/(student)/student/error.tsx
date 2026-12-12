"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Button } from "@yanpb/ui";

/** 学生端错误态：保留 AppShell（布局不中断），给出重试入口。 */
export default function StudentError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="space-y-4">
      <div className="mx-auto max-w-lg space-y-4 rounded-lg border border-border bg-card p-6 text-center shadow-sm">
        <div className="mx-auto grid size-12 place-items-center rounded-full bg-destructive/10 text-destructive">
          <AlertTriangle className="size-6" />
        </div>
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">页面加载失败</h1>
          <p className="text-sm text-muted-foreground">
            {error.message || "可能是网络或数据库连接问题，请稍后重试。"}
          </p>
          {error.digest ? <p className="text-xs text-muted-foreground">错误编号：{error.digest}</p> : null}
        </div>
        <div className="flex justify-center gap-2">
          <Button onClick={() => reset()}>重试</Button>
          <Button variant="outline" asChild>
            <Link href="/student/home">返回训练中心</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
