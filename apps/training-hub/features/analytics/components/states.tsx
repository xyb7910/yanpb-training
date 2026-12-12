import { switchWorkspace } from "@/lib/auth/actions";
import Link from "next/link";
import { AlertTriangle, BarChart3 } from "lucide-react";
import { Button, EmptyState } from "@yanpb/ui";
import type { AnalyticsOrgContext } from "../org-context";

export function QueryErrorState({
  title = "数据加载失败",
  message,
  backHref,
  backLabel = "返回教练工作台",
}: {
  title?: string;
  message: string;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <EmptyState
      icon={<AlertTriangle className="size-5 text-destructive" />}
      title={title}
      description={message}
      action={
        backHref ? (
          <Button variant="outline" asChild>
            <Link href={backHref}>{backLabel}</Link>
          </Button>
        ) : undefined
      }
    />
  );
}

export function NoAnalyticsOrgState({ description }: { description?: string }) {
  return (
    <EmptyState
      icon={<BarChart3 className="size-5" />}
      title="没有可用的教练机构"
      description={
        description ?? "你还没有加入任何机构，或当前机构角色是学生。请联系机构管理员分配角色。"
      }
      action={
        <Button variant="outline" asChild>
          <Link href="/">返回首页</Link>
        </Button>
      }
    />
  );
}

/** 页面顶部机构条：显示当前机构并支持 ?org= 切换。 */
export function CoachOrgBar({ ctx, basePath }: { ctx: AnalyticsOrgContext; basePath: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-1">
        <BarChart3 className="size-3.5" />
        当前机构：<span className="font-medium text-foreground">{ctx.membership.name}</span>
      </span>
      {ctx.options.length > 1 ? (
        <div className="inline-flex flex-wrap items-center gap-1.5">
          <span>切换：</span>
          {ctx.options
            .filter((option) => option.orgId !== ctx.membership.orgId)
            .map((option) => (
              <form key={option.orgId} action={switchWorkspace.bind(null, option.orgId, basePath)}>
                <button className="min-h-9 cursor-pointer rounded-md border px-3 hover:bg-muted hover:text-foreground">
                  {option.name}
                </button>
              </form>
            ))}
        </div>
      ) : null}
    </div>
  );
}
