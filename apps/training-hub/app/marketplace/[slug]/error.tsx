"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Alert, Button } from "@yanpb/ui";

export default function MarketplaceDetailError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="page-container py-16">
      <div className="mx-auto max-w-xl space-y-4">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="size-5" />
          </span>
          <div>
            <h1 className="text-lg font-semibold">题单详情加载失败</h1>
            <p className="text-sm text-muted-foreground">可能是数据库连接异常或该题单的公开数据不完整。</p>
          </div>
        </div>
        <Alert variant="error" title="错误信息">
          页面渲染时发生异常。请重试；如果持续出现，请返回市场列表或联系平台管理员。
        </Alert>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => reset()}>重试</Button>
          <Button variant="outline" asChild>
            <Link href="/marketplace">返回题单市场</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
