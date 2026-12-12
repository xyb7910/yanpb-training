import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Alert, Badge, Button, EmptyState, PageHeader } from "@yanpb/ui";
import { requireUser } from "@/lib/auth/session";
import { getMyCalendar } from "@/features/student/queries";
import { CalendarGrid } from "@/features/student/components/calendar-grid";
import {
  addMonths,
  buildCalendarCells,
  formatMonthTitle,
  monthKey,
  parseMonthParam,
  shanghaiMonthKey,
} from "@/features/student/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "训练日历" };

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function StudentCalendarPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const { year, month } = parseMonthParam(params.month);
  const { user } = await requireUser();
  const data = await getMyCalendar(user.id, year, month);
  const cells = buildCalendarCells(year, month);

  const previous = addMonths(year, month, -1);
  const next = addMonths(year, month, 1);
  const previousHref = `/student/calendar?month=${monthKey(previous.year, previous.month)}`;
  const nextHref = `/student/calendar?month=${monthKey(next.year, next.month)}`;
  const currentMonthHref = "/student/calendar";
  const isCurrentMonth = monthKey(year, month) === shanghaiMonthKey(new Date());
  const hasMarks = data.dueCount > 0 || data.completedCount > 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="训练日历"
        description="按月查看任务截止日与已完成日，点击条目可进入任务详情。"
        breadcrumb={[{ label: "学生端", href: "/student/home" }, { label: "训练日历" }]}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="outline" size="sm" asChild>
              <Link href={previousHref} aria-label="上个月">
                <ChevronLeft className="size-4" />
                上月
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={currentMonthHref}>本月</Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={nextHref} aria-label="下个月">
                下月
                <ChevronRight className="size-4" />
              </Link>
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">{formatMonthTitle(year, month)}</h2>
          <p className="text-xs text-muted-foreground">
            当月截止任务 {data.dueCount} 个 · 已完成 {data.completedCount} 个
            {isCurrentMonth ? " · 当前月份" : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <span className="size-2.5 rounded-sm bg-warning/60" aria-hidden />
            任务截止
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2.5 rounded-sm bg-success/60" aria-hidden />
            已完成
          </span>
        </div>
      </div>

      {data.error ? (
        <Alert variant="error" title="训练日历加载失败">
          {data.error}
        </Alert>
      ) : null}

      {!hasMarks ? (
        <div className="space-y-3">
          <CalendarGrid cells={cells} dueByDay={data.dueByDay} completedByDay={data.completedByDay} />
          <EmptyState
            icon={<CalendarDays className="size-5" />}
            title="本月暂无训练安排"
            description="本月没有截止的任务与已完成的训练记录。切换到其他月份，或去任务列表查看全部任务。"
            action={
              <Button variant="outline" asChild>
                <Link href="/student/tasks">查看全部任务</Link>
              </Button>
            }
          />
        </div>
      ) : (
        <CalendarGrid cells={cells} dueByDay={data.dueByDay} completedByDay={data.completedByDay} />
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="outline">共 {data.dueCount + data.completedCount} 条日历标记</Badge>
        <span>日历按北京时间（Asia/Shanghai）划分日期。</span>
      </div>
    </div>
  );
}
