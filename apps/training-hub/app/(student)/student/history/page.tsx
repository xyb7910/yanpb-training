import Link from "next/link";
import { CheckCircle2, History as HistoryIcon, ListChecks, Send } from "lucide-react";
import {
  Alert,
  BarChart,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  PageHeader,
  Progress,
  StatCard,
} from "@yanpb/ui";
import { formatDate, formatPercent } from "@/lib/format";
import { requireUser } from "@/lib/auth/session";
import { getStudentHistory } from "@/features/student/queries";
import { AssignmentTypeBadge } from "@/features/student/components/status-badges";

export const dynamic = "force-dynamic";

export const metadata = { title: "训练历史" };

export default async function StudentHistoryPage() {
  const { user } = await requireUser();
  const history = await getStudentHistory(user.id);
  const stats = history.taskStats;
  const percent = Math.round(stats.completionRatio * 100);
  const empty = history.submissionTotal === 0 && stats.total === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="训练历史"
        description="按月份汇总最近 6 个月的提交与通过情况，以及任务完成统计。"
        breadcrumb={[{ label: "学生端", href: "/student/home" }, { label: "训练历史" }]}
        actions={
          <Button variant="outline" asChild>
            <Link href="/student/submissions">查看提交记录</Link>
          </Button>
        }
      />

      {history.error ? (
        <Alert variant="error" title="训练历史加载失败">
          {history.error}
        </Alert>
      ) : null}

      {empty ? (
        <EmptyState
          icon={<HistoryIcon className="size-5" />}
          title="暂无训练历史"
          description="完成教练分发的任务并登记提交后，这里会按月份统计你的训练数据。"
          action={
            <Button variant="outline" asChild>
              <Link href="/student/tasks">去我的任务</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="累计提交" value={history.submissionTotal} hint="含待审核与未通过" icon={<Send className="size-4" />} />
            <StatCard
              label="已验证通过"
              value={history.verifiedTotal}
              hint="教练核实 OJ 通过的提交"
              icon={<CheckCircle2 className="size-4" />}
            />
            <StatCard
              label="待审核提交"
              value={history.pendingTotal}
              hint="等待教练核实"
              icon={<HistoryIcon className="size-4" />}
            />
            <StatCard
              label="任务完成率"
              value={formatPercent(stats.completionRatio)}
              hint={`${stats.completed} / ${Math.max(0, stats.total - stats.exempt)} 个任务`}
              icon={<ListChecks className="size-4" />}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>近 6 个月提交数</CardTitle>
                <CardDescription>按提交时间（北京时间）统计每月登记的提交</CardDescription>
              </CardHeader>
              <CardContent>
                <BarChart
                  data={history.months.map((month) => ({
                    label: month.label,
                    value: month.submissions,
                    hint: `${month.submissions} 次`,
                  }))}
                  emptyLabel="最近 6 个月还没有提交记录"
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>近 6 个月通过数</CardTitle>
                <CardDescription>已由教练核实通过（verified）的提交</CardDescription>
              </CardHeader>
              <CardContent>
                <BarChart
                  data={history.months.map((month) => ({
                    label: month.label,
                    value: month.verified,
                    hint: `${month.verified} 次`,
                  }))}
                  emptyLabel="最近 6 个月还没有通过审核的提交"
                />
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>任务完成情况</CardTitle>
                <CardDescription>只统计你作为接收人的任务，豁免任务不计入完成率</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>整体完成率</span>
                    <span className="tabular-nums">
                      {percent}%（{stats.completed}/{Math.max(0, stats.total - stats.exempt)}）
                    </span>
                  </div>
                  <Progress value={percent} tone={percent >= 100 ? "success" : "primary"} />
                </div>
                <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div className="rounded-md border border-border p-2.5">
                    <dt className="text-xs text-muted-foreground">接收任务</dt>
                    <dd className="mt-1 text-lg font-semibold tabular-nums">{stats.total}</dd>
                  </div>
                  <div className="rounded-md border border-border p-2.5">
                    <dt className="text-xs text-muted-foreground">已完成</dt>
                    <dd className="mt-1 text-lg font-semibold tabular-nums text-success">{stats.completed}</dd>
                  </div>
                  <div className="rounded-md border border-border p-2.5">
                    <dt className="text-xs text-muted-foreground">进行中</dt>
                    <dd className="mt-1 text-lg font-semibold tabular-nums">{stats.inProgress}</dd>
                  </div>
                  <div className="rounded-md border border-border p-2.5">
                    <dt className="text-xs text-muted-foreground">已逾期</dt>
                    <dd className="mt-1 text-lg font-semibold tabular-nums text-destructive">{stats.overdue}</dd>
                  </div>
                </dl>
                {stats.exempt > 0 ? (
                  <p className="text-xs text-muted-foreground">另有 {stats.exempt} 个任务被教练豁免。</p>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>最近完成的任务</CardTitle>
                <CardDescription>最近 5 个已完成的任务</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {history.recentCompleted.length === 0 ? (
                  <p className="text-sm text-muted-foreground">还没有已完成的任务，继续加油。</p>
                ) : (
                  history.recentCompleted.map(({ recipient, assignment }) => (
                    <Link
                      key={recipient.id}
                      href={`/student/tasks/${assignment.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2.5 text-sm transition-colors hover:bg-muted/40"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <AssignmentTypeBadge type={assignment.assignment_type} />
                        <span className="truncate">{assignment.title}</span>
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {recipient.completed_at ? formatDate(recipient.completed_at) : "—"}
                      </span>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
