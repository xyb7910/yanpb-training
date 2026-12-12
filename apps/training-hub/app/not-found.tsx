import Link from "next/link";
import { Compass } from "lucide-react";
import { Button } from "@yanpb/ui";

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-md space-y-4 rounded-lg border border-border bg-card p-6 text-center shadow-sm">
        <div className="mx-auto grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
          <Compass className="size-6" />
        </div>
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">页面不存在或无权访问</h1>
          <p className="text-sm text-muted-foreground">
            链接可能已失效，或你不在该机构/班级中。如果你确认应有权限，请联系机构管理员。
          </p>
        </div>
        <div className="flex justify-center gap-2">
          <Button asChild>
            <Link href="/">返回首页</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/student/home">我的训练中心</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
