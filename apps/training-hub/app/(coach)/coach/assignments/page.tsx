import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, Plus } from "lucide-react";
import {
  ASSIGNMENT_STATUSES,
  ASSIGNMENT_STATUS_LABELS,
  ASSIGNMENT_STATUS_VARIANTS,
  ASSIGNMENT_TYPES,
  ASSIGNMENT_TYPE_LABELS,
} from "@yanpb/shared-types";
import {
  Badge,
  Button,
  EmptyState,
  PageHeader,
  Pagination,
  Progress,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@yanpb/ui";
import { requireUser } from "@/lib/auth/session";
import { formatDateTime, formatRelative } from "@/lib/format";
import {
  buildQueryString,
  readPageParam,
  readSearchParam,
  resolveCoachingOrg,
  type SearchParamsInput,
} from "@/features/assignments/org-context";
import { loadAssignmentsPage, percent } from "@/features/assignments/queries";
import { AssignmentsFilter } from "@/features/assignments/components/assignments-filter";
import {
  CoachOrgBar,
  NoCoachingOrgState,
  QueryErrorState,
} from "@/features/assignments/components/states";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "训练任务" };

type PageProps = {
  searchParams: Promise<SearchParamsInput>;
};

export default async function CoachAssignmentsPage({ searchParams }: PageProps) {
  await requireUser();
  const sp = await searchParams;
  const orgParam = readSearchParam(sp, "org");
  const q = readSearchParam(sp, "q")?.trim() ?? "";
  const page = readPageParam(sp);
  const statusParam = readSearchParam(sp, "status");
  const typeParam = readSearchParam(sp, "type");
  const status = ASSIGNMENT_STATUSES.find((value) => value === statusParam);
  const type = ASSIGNMENT_TYPES.find((value) => value === typeParam);

  const ctx = await resolveCoachingOrg({ orgParam });
  if (!ctx) {
    return (
      <div className="space-y-4">
        <PageHeader title="训练任务" description="创建并分发训练任务，跟踪多班级完成情况。" />
        <NoCoachingOrgState />
      </div>
    );
  }

  const orgId = ctx.membership.orgId;
  const loaded = await loadAssignmentsPage({ orgId, q: q || undefined, status, type, page });

  const headerActions = (
    <Button asChild>
      <Link href={`/coach/assignments/new?org=${orgId}`}>
        <Plus className="size-4" />
        新建任务
      </Link>
    </Button>
  );

  const query = {
    org: orgId,
    q: q || undefined,
    status,
    type,
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="训练任务"
        description="创建并分发训练任务，跟踪多班级完成情况。"
        breadcrumb={[{ label: "教练工作台", href: "/coach/assignments" }, { label: "训练任务" }]}
        actions={headerActions}
      />
      <CoachOrgBar ctx={ctx} basePath="/coach/assignments" />

      <AssignmentsFilter orgId={orgId} initial={{ q: q || undefined, status, type }} />

      {"error" in loaded ? (
        <QueryErrorState message={loaded.error} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="任务总数" value={loaded.data.total} hint="当前筛选条件下" />
            <StatCard
              label="本页接收人数"
              value={sum(loaded.data.rows.map((row) => row.recipientCount))}
            />
            <StatCard
              label="本页已完成人次"
              value={sum(loaded.data.rows.map((row) => row.completedCount))}
            />
            <StatCard
              label="本页平均完成率"
              value={`${percent(
                sum(loaded.data.rows.map((row) => row.completedCount)),
                sum(loaded.data.rows.map((row) => row.recipientCount)),
              )}%`}
              hint="已完成 / 接收人数"
            />
          </div>

          {loaded.data.rows.length === 0 ? (
            <EmptyState
              icon={<ClipboardList className="size-5" />}
              title={q || status || type ? "没有匹配的任务" : "还没有训练任务"}
              description={
                q || status || type
                  ? "试试清空筛选条件，或调整搜索关键字。"
                  : "创建任务并发布到班级，学生登录后即可在任务中心看到。"
              }
              action={
                <Button asChild variant={q || status || type ? "outline" : "default"}>
                  <Link href={`/coach/assignments?org=${orgId}`}>
                    {q || status || type ? "清空筛选" : "创建第一个任务"}
                  </Link>
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-56">任务</TableHead>
                    <TableHead>类型</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead>发布对象</TableHead>
                    <TableHead className="min-w-40">接收 / 完成</TableHead>
                    <TableHead>题目</TableHead>
                    <TableHead>截止时间</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loaded.data.rows.map((row) => (
                    <TableRow key={row.assignment.id}>
                      <TableCell>
                        <Link
                          href={`/coach/${row.assignment.assignment_type === "contest" ? "contests" : "assignments"}/${row.assignment.id}?org=${orgId}`}
                          className="font-medium transition-colors hover:text-primary"
                        >
                          {row.assignment.title}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          创建于 {formatRelative(row.assignment.created_at)}
                        </p>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {ASSIGNMENT_TYPE_LABELS[row.assignment.assignment_type]}
                      </TableCell>
                      <TableCell>
                        <Badge variant={ASSIGNMENT_STATUS_VARIANTS[row.assignment.status]}>
                          {ASSIGNMENT_STATUS_LABELS[row.assignment.status]}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {row.classTargetCount} 个班级
                        {row.studentTargetCount > 0 ? ` · ${row.studentTargetCount} 名学生` : ""}
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          <p className="text-xs text-muted-foreground">
                            {row.assignment.status === "draft"
                              ? `接收 ${row.recipientCount} 人（草稿，发布后学生可见）`
                              : `${row.completedCount} / ${row.recipientCount} 人完成`}
                          </p>
                          <Progress
                            value={row.completionPercent}
                            tone={row.completionPercent >= 100 ? "success" : "primary"}
                          />
                        </div>
                      </TableCell>
                      <TableCell className="tabular-nums">{row.itemCount}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {row.assignment.due_at ? (
                          <span title={formatDateTime(row.assignment.due_at)}>
                            {formatDateTime(row.assignment.due_at)}
                          </span>
                        ) : (
                          "不限"
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="outline" size="sm" asChild>
                          <Link
                            href={`/coach/${row.assignment.assignment_type === "contest" ? "contests" : "assignments"}/${row.assignment.id}?org=${orgId}`}
                          >
                            查看
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <Pagination
                page={loaded.data.page}
                totalPages={Math.max(1, Math.ceil(loaded.data.total / loaded.data.pageSize))}
                hrefFor={(nextPage) =>
                  `/coach/assignments${buildQueryString({ ...query, page: nextPage })}`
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
