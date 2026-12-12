import type { Metadata } from "next";
import Link from "next/link";
import { BarChart, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, PageHeader, StatCard } from "@yanpb/ui";
import { requireUser } from "@/lib/auth/session";
import { DonutStat, ProgressBarList, RankTable, TrendBars } from "@/components/charts";
import {
  buildQueryString,
  readSearchParam,
  resolveAnalyticsOrg,
  type SearchParamsInput,
} from "@/features/analytics/org-context";
import { loadAnalyticsData, percent } from "@/features/analytics/queries";
import { analyticalFilterLabel, parseAnalyticsRange } from "@/features/analytics/range";
import { AnalyticsFilters } from "@/features/analytics/components/analytics-filters";
import { CoachOrgBar, NoAnalyticsOrgState, QueryErrorState } from "@/features/analytics/components/states";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "训练分析" };

type PageProps = {
  searchParams: Promise<SearchParamsInput>;
};

export default async function CoachAnalyticsPage({ searchParams }: PageProps) {
  await requireUser();
  const sp = await searchParams;
  const range = parseAnalyticsRange(readSearchParam(sp, "range"));
  const classId = readSearchParam(sp, "class");

  const ctx = await resolveAnalyticsOrg({ orgParam: readSearchParam(sp, "org") });
  if (!ctx) {
    return (
      <div className="space-y-4">
        <PageHeader title="训练分析" description="按班级、知识点与学生维度查看真实训练数据。" />
        <NoAnalyticsOrgState />
      </div>
    );
  }

  const orgId = ctx.membership.orgId;
  const loaded = await loadAnalyticsData({ orgId, classId, range });

  return (
    <div className="space-y-5">
      <PageHeader
        title="训练分析"
        description="班级完成率、知识点完成情况、学生完成度与近期趋势；数据全部来自真实提交与接收记录。"
        breadcrumb={[{ label: "教练工作台" }, { label: "训练分析" }]}
        actions={
          <span className="text-xs text-muted-foreground">
            统计口径：{analyticalFilterLabel(range)}
            {classId ? " · 已按班级筛选" : " · 全部班级"}
          </span>
        }
      />
      <CoachOrgBar ctx={ctx} basePath="/coach/analytics" />

      {"error" in loaded ? (
        <QueryErrorState message={loaded.error} />
      ) : (
        <>
          <AnalyticsFilters orgId={orgId} classId={classId} range={range} classes={loaded.data.classes} />

          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="grid gap-3 sm:grid-cols-2">
              <StatCard
                label="统计任务数"
                value={loaded.data.summary.assignmentCount}
                hint="已发布/已结束的日常与专项训练（不含模拟赛）"
              />
              <StatCard
                label="接收人次"
                value={loaded.data.summary.recipientCount}
                hint="任务 × 学生去重后的接收记录"
              />
              <StatCard
                label="已完成人次"
                value={loaded.data.summary.completedCount}
                hint={`整体完成率 ${loaded.data.summary.completionPercent}%`}
              />
              <StatCard label="覆盖班级" value={loaded.data.summary.classCount} hint="有接收数据的班级数" />
            </div>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">整体完成率</CardTitle>
                <CardDescription>已完成接收人 / 全部接收人</CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-center">
                <DonutStat
                  percent={loaded.data.summary.completionPercent}
                  caption={`${loaded.data.summary.completedCount} / ${loaded.data.summary.recipientCount} 人次`}
                  tone={loaded.data.summary.completionPercent >= 80 ? "success" : "primary"}
                />
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>班级完成率</CardTitle>
                <CardDescription>
                  {loaded.data.classCompletionSource === "view"
                    ? "数据来源：training.v_class_assignment_completion。"
                    : "视图不可用，已回退到 assignment_targets + assignment_recipients 分步聚合。"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {loaded.data.classCompletionSource === "fallback" ? (
                  <p className="mb-3 rounded-md border border-warning/30 bg-warning/10 p-2 text-xs text-foreground">
                    班级完成率视图暂不可用（{loaded.data.classCompletionError ?? "未知原因"}），以下为分步聚合结果。
                  </p>
                ) : null}
                {loaded.data.classCompletion.length === 0 ? (
                  <EmptyState
                    title="暂无班级完成数据"
                    description="当前时间范围内没有已发布任务，或任务未发布到任何班级。"
                    className="py-8"
                  />
                ) : (
                  <ProgressBarList
                    items={loaded.data.classCompletion.map((row) => ({
                      label: row.className,
                      value: row.completionPercent,
                      hint: `${row.completedCount}/${row.studentCount} 人次 · ${row.completionPercent}%`,
                      tone: row.completionPercent >= 80 ? "success" : row.completionPercent >= 40 ? "primary" : "warning",
                    }))}
                    max={100}
                  />
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>知识点完成情况</CardTitle>
                <CardDescription>
                  统计口径：同一学生对同一题只计一次，仅「已审核通过」计为完成；按提交量取前 12 个知识点。
                </CardDescription>
              </CardHeader>
              <CardContent>
                {loaded.data.knowledge.length === 0 ? (
                  <EmptyState
                    title="暂无知识点数据"
                    description="需要为题目打上知识点标签（training.problem_tags），并有学生提交记录。"
                    className="py-8"
                  />
                ) : (
                  <BarChart
                    data={loaded.data.knowledge.map((row) => ({
                      label: row.name,
                      value: row.accepted,
                      hint: `${row.accepted}/${row.total} · ${row.completionPercent}%`,
                    }))}
                  />
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>学生完成度 · Top 10</CardTitle>
                <CardDescription>按完成率排序（同一学生跨任务汇总）。</CardDescription>
              </CardHeader>
              <CardContent>
                <RankTable
                  rows={loaded.data.students.top.map((row) => ({
                    id: row.studentId,
                    label: row.displayName,
                    value: `${row.completed}/${row.total}`,
                    detail: `${row.completionPercent}%`,
                    percent: row.completionPercent,
                  }))}
                  valueLabel="完成/接收"
                  detailLabel="完成率"
                  emptyLabel="暂无学生完成数据"
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>学生完成度 · Bottom 10</CardTitle>
                <CardDescription>完成率最低的学生（学生不足时按中位数拆分，不与 Top 重叠）。</CardDescription>
              </CardHeader>
              <CardContent>
                <RankTable
                  rows={loaded.data.students.bottom.map((row) => ({
                    id: row.studentId,
                    label: row.displayName,
                    value: `${row.completed}/${row.total}`,
                    detail: `${row.completionPercent}%`,
                    percent: row.completionPercent,
                  }))}
                  valueLabel="完成/接收"
                  detailLabel="完成率"
                  emptyLabel="暂无学生完成数据"
                />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>近期任务完成趋势</CardTitle>
              <CardDescription>
                {loaded.data.trend.mode === "week" ? "按近 8 个自然周（Asia/Shanghai）统计。" : "按近 6 个自然月（Asia/Shanghai）统计。"}
                纵轴为完成率，标签为「完成人次 / 接收人次」。
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TrendBars
                buckets={loaded.data.trend.buckets.map((bucket) => ({
                  label: bucket.label,
                  value: bucket.completionPercent,
                  hint: `${bucket.completed}/${bucket.total} 人次 · ${percent(bucket.completed, bucket.total)}%`,
                }))}
              />
            </CardContent>
          </Card>

          <div className="space-y-2 rounded-md border border-border bg-muted/20 p-3 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">数据口径说明</p>
            <ul className="list-inside list-disc space-y-1">
              <li>仅统计「已发布 / 已结束」的日常训练与专项训练任务，模拟赛单独统计。</li>
              <li>完成率 = assignment_recipients 状态为 completed 的接收人 / 全部接收人。</li>
              <li>知识点完成 = 同一学生对同一题的提交去重后，状态为 verified 的比例。</li>
              {loaded.data.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
            {classId ? (
              <p>
                当前已按班级筛选，可
                <Link
                  className="mx-1 text-primary hover:underline"
                  href={`/coach/analytics${buildQueryString({ org: orgId, range })}`}
                >
                  查看全部班级
                </Link>
                。
              </p>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
