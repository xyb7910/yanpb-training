import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Trophy } from "lucide-react";
import {
  ASSIGNMENT_STATUSES,
  ASSIGNMENT_STATUS_LABELS,
  ASSIGNMENT_STATUS_VARIANTS,
  SCOREBOARD_VISIBILITY_LABELS,
  SCORING_MODE_LABELS,
} from "@yanpb/shared-types";
import {
  Badge,
  Button,
  EmptyState,
  PageHeader,
  Pagination,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@yanpb/ui";
import { requireUser } from "@/lib/auth/session";
import { formatDateTime, formatDuration, formatRelative } from "@/lib/format";
import {
  buildQueryString,
  readPageParam,
  readSearchParam,
  resolveContestOrg,
  type SearchParamsInput,
} from "@/features/contests/org-context";
import { loadContestsPage } from "@/features/contests/queries";
import {
  CONTEST_PHASE_LABELS,
  CONTEST_PHASE_VARIANTS,
  contestPhase,
} from "@/features/contests/status";
import { ContestStatusFilter } from "@/features/contests/components/contest-filters";
import { CoachOrgBar, NoContestOrgState, QueryErrorState } from "@/features/contests/components/states";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "模拟赛" };

type PageProps = {
  searchParams: Promise<SearchParamsInput>;
};

export default async function CoachContestsPage({ searchParams }: PageProps) {
  await requireUser();
  const sp = await searchParams;
  const statusParam = readSearchParam(sp, "status");
  const status = ASSIGNMENT_STATUSES.find((value) => value === statusParam);
  const page = readPageParam(sp);

  const ctx = await resolveContestOrg({ orgParam: readSearchParam(sp, "org"), allowAssistant: true });
  if (!ctx) {
    return (
      <div className="space-y-4">
        <PageHeader title="模拟赛" description="组织外部 OJ 模拟赛：发布参赛任务、跟踪榜单、确认成绩与赛后复盘。" />
        <NoContestOrgState />
      </div>
    );
  }

  const orgId = ctx.membership.orgId;
  const loaded = await loadContestsPage({ orgId, status, page });

  return (
    <div className="space-y-5">
      <PageHeader
        title="模拟赛"
        description="组织外部 OJ 模拟赛：发布参赛任务、跟踪榜单、确认成绩与赛后复盘。"
        breadcrumb={[{ label: "教练工作台" }, { label: "模拟赛" }]}
        actions={
          ctx.canManage ? (
            <Button asChild>
              <Link href={`/coach/contests/new?org=${orgId}`}>
                <Plus className="size-4" />
                新建比赛
              </Link>
            </Button>
          ) : undefined
        }
      />
      <CoachOrgBar ctx={ctx} basePath="/coach/contests" />

      <ContestStatusFilter orgId={orgId} status={status} />

      {"error" in loaded ? (
        <QueryErrorState message={loaded.error} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="比赛总数" value={loaded.data.total} hint="当前筛选条件下" />
            <StatCard
              label="本页参赛人数"
              value={sum(loaded.data.rows.map((row) => row.recipientCount))}
              hint="按学生去重后的接收人数"
            />
            <StatCard
              label="进行中"
              value={loaded.data.rows.filter((row) => contestPhase(row.assignment) === "running").length}
              hint="按开始/结束时间计算"
            />
            <StatCard
              label="未开始"
              value={loaded.data.rows.filter((row) => contestPhase(row.assignment) === "scheduled").length}
              hint="已发布但未到开始时间"
            />
          </div>

          {loaded.data.rows.length === 0 ? (
            <EmptyState
              icon={<Trophy className="size-5" />}
              title={status ? "没有该状态的比赛" : "还没有模拟赛"}
              description={
                status
                  ? "试试清空状态筛选，或新建一场比赛。"
                  : "模拟赛基于已发布的题单版本，可发布到多个班级并生成榜单。"
              }
              action={
                ctx.canManage ? (
                  <Button asChild variant={status ? "outline" : "default"}>
                    <Link href={status ? `/coach/contests?org=${orgId}` : `/coach/contests/new?org=${orgId}`}>
                      {status ? "清空筛选" : "创建第一场比赛"}
                    </Link>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-3">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-56">比赛</TableHead>
                    <TableHead>比赛窗口</TableHead>
                    <TableHead>时长</TableHead>
                    <TableHead>计分 / 榜单</TableHead>
                    <TableHead>参赛</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loaded.data.rows.map((row) => {
                    const phase = contestPhase(row.assignment);
                    return (
                      <TableRow key={row.assignment.id}>
                        <TableCell>
                          <Link
                            href={`/coach/contests/${row.assignment.id}?org=${orgId}`}
                            className="font-medium transition-colors hover:text-primary"
                          >
                            {row.assignment.title}
                          </Link>
                          <p className="text-xs text-muted-foreground">
                            创建于 {formatRelative(row.assignment.created_at)} · {row.itemCount} 题 ·
                            {row.classTargetCount} 个班级
                          </p>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          <p>开始 {formatDateTime(row.assignment.start_at)}</p>
                          <p>结束 {formatDateTime(row.assignment.due_at)}</p>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {row.config ? formatDuration(row.config.duration_seconds) : "—"}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          <p>
                            {row.config
                              ? SCORING_MODE_LABELS[row.config.scoring_mode].split("（")[0]
                              : "配置缺失"}
                          </p>
                          <p>
                            {row.config
                              ? SCOREBOARD_VISIBILITY_LABELS[row.config.scoreboard_visibility]
                              : "—"}
                          </p>
                        </TableCell>
                        <TableCell className="text-sm tabular-nums">
                          {row.assignment.status === "draft" ? (
                            <span className="text-xs text-muted-foreground">发布后生成</span>
                          ) : (
                            `${row.recipientCount} 人`
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col items-start gap-1">
                            <Badge variant={CONTEST_PHASE_VARIANTS[phase]}>{CONTEST_PHASE_LABELS[phase]}</Badge>
                            <Badge variant={ASSIGNMENT_STATUS_VARIANTS[row.assignment.status]}>
                              {ASSIGNMENT_STATUS_LABELS[row.assignment.status]}
                            </Badge>
                            {row.config?.score_confirmed_at ? (
                              <span className="text-[11px] text-muted-foreground">成绩已确认</span>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="outline" size="sm" asChild>
                            <Link href={`/coach/contests/${row.assignment.id}?org=${orgId}`}>工作台</Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              <Pagination
                page={loaded.data.page}
                totalPages={Math.max(1, Math.ceil(loaded.data.total / loaded.data.pageSize))}
                hrefFor={(nextPage) =>
                  `/coach/contests${buildQueryString({ org: orgId, status, page: nextPage === 1 ? undefined : nextPage })}`
                }
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
