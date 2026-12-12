"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Button } from "@yanpb/ui";

export default function AdminError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="grid min-h-[60dvh] place-items-center px-4">
      <div className="w-full max-w-md space-y-4 rounded-lg border border-border bg-card p-6 text-center shadow-sm">
        <div className="mx-auto grid size-12 place-items-center rounded-full bg-destructive/10 text-destructive">
          <AlertTriangle className="size-6" />
        </div>
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">平台管理页面加载失败</h1>
          <p className="text-sm text-muted-foreground">
            可能是网络或数据库连接问题，也可能是当前账号没有平台管理权限。你可以重试，或返回概览页。
          </p>
        </div>
        <div className="flex justify-center gap-2">
          <Button onClick={() => reset()}>重试</Button>
          <Button variant="outline" asChild>
            <Link href="/admin/dashboard">返回概览</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
