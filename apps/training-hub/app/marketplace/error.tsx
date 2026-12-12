"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Alert, Button } from "@yanpb/ui";

export default function MarketplaceError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="page-container py-16">
      <div className="mx-auto max-w-xl space-y-4">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="size-5" />
          </span>
          <div>
            <h1 className="text-lg font-semibold">题单市场加载失败</h1>
            <p className="text-sm text-muted-foreground">可能是数据库连接异常或权限配置问题。</p>
          </div>
        </div>
        <Alert variant="error" title="错误信息">
          页面渲染时发生异常。请重试；如果持续出现，请联系平台管理员检查 Supabase 连接与 migrations 是否已执行。
        </Alert>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => reset()}>重试</Button>
          <Button variant="outline" asChild>
            <Link href="/marketplace">刷新市场列表</Link>
          </Button>
          <Button variant="ghost" asChild>
            <Link href="/">返回首页</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
