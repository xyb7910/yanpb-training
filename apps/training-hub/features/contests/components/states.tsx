import { switchWorkspace } from "@/lib/auth/actions";
import Link from "next/link";
import type { ReactNode } from "react";
import { AlertTriangle, Building2 } from "lucide-react";
import { Button, EmptyState } from "@yanpb/ui";
import type { ContestOrgContext } from "../org-context";

/** 数据库/网络错误态（页面级，不抛异常，保留可读中文提示）。 */
export function QueryErrorState({
  title = "数据加载失败",
  message,
  backHref,
  backLabel = "返回比赛列表",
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

/** 当前用户没有任何可用于模拟赛工作台的机构。 */
export function NoContestOrgState({ description }: { description?: string }) {
  return (
    <EmptyState
      icon={<Building2 className="size-5" />}
      title="没有可用的教练机构"
      description={
        description ??
        "你还没有加入任何机构，或当前机构角色不是教练及以上。请联系机构管理员分配角色。"
      }
      action={
        <Button variant="outline" asChild>
          <Link href="/">返回首页</Link>
        </Button>
      }
    />
  );
}

/**
 * 页面顶部机构条：显示当前机构；若用户有多个可用机构，提供切换入口。
 * /coach 路由不带 orgSlug，机构切换同步更新工作区偏好。
 */
export function CoachOrgBar({
  ctx,
  basePath,
  className,
}: {
  ctx: ContestOrgContext;
  basePath: string;
  className?: string;
}) {
  return (
    <div
      className={["flex flex-wrap items-center gap-2 text-xs text-muted-foreground", className]
        .filter(Boolean)
        .join(" ")}
    >
      <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-1">
        <Building2 className="size-3.5" />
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

/** 工作台小节标题（卡片内使用）。 */
export function SectionHeading({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="space-y-0.5">
        <h3 className="text-base leading-none font-semibold tracking-tight">{title}</h3>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions}
    </div>
  );
}
