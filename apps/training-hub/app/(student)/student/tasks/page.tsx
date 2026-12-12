import Link from "next/link";
import { ListTodo } from "lucide-react";
import { Alert, Button, EmptyState, PageHeader, Pagination } from "@yanpb/ui";
import { PAGE_SIZE } from "@yanpb/shared-types";
import { pageSchema } from "@yanpb/shared-validation";
import { requireUser } from "@/lib/auth/session";
import { getMyTasks } from "@/features/student/queries";
import { FilterTabs, type FilterTab } from "@/features/student/components/filter-tabs";
import { TaskCard } from "@/features/student/components/task-card";
import {
  TASK_STATUS_FILTERS,
  TASK_STATUS_FILTER_LABELS,
  parseTaskStatusFilter,
  type TaskStatusFilter,
} from "@/features/student/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "我的任务" };

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function listHref(status: TaskStatusFilter, page: number): string {
  const params = new URLSearchParams();
  if (status !== "all") params.set("status", status);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/student/tasks?${query}` : "/student/tasks";
}

const EMPTY_DESCRIPTION: Record<TaskStatusFilter, string> = {
  all: "教练还未向你分发训练任务。加入班级后，新任务会自动出现在这里。",
  in_progress: "没有进行中的任务，休息一下或去「提交记录」看看历史提交。",
  completed: "还没有已完成的任务。完成任务（所有必做题通过审核）后会显示在这里。",
  overdue: "没有已逾期的任务，保持节奏。",
};

export default async function StudentTasksPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const status = parseTaskStatusFilter(params.status);
  const pageParsed = pageSchema.safeParse(params.page);
  const page = pageParsed.success ? pageParsed.data : 1;

  const { user } = await requireUser();
  const result = await getMyTasks(user.id, { status, page });
  const totalPages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));

  const tabs: FilterTab[] = TASK_STATUS_FILTERS.map((value) => ({
    value,
    label: TASK_STATUS_FILTER_LABELS[value],
    href: listHref(value, 1),
    active: value === status,
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        title="我的任务"
        description="教练分发给你的训练任务，按截止时间与状态筛选。点击任务可查看题目并登记提交。"
        breadcrumb={[{ label: "学生端" }, { label: "我的任务" }]}
        actions={
          <Button variant="outline" asChild>
            <Link href="/student/calendar">按日历查看</Link>
          </Button>
        }
      />

      <FilterTabs tabs={tabs} ariaLabel="任务状态筛选" />

      {result.error ? (
        <Alert variant="error" title="任务列表加载失败">
          {result.error}
        </Alert>
      ) : null}

      {result.items.length === 0 ? (
        <EmptyState
          icon={<ListTodo className="size-5" />}
          title={result.error ? "暂时无法显示任务" : "暂无任务"}
          description={EMPTY_DESCRIPTION[status]}
          action={
            <Button variant="outline" asChild>
              <Link href="/student/tasks">查看全部任务</Link>
            </Button>
          }
        />
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            共 {result.total} 个任务 · 第 {page} / {totalPages} 页
          </p>
          <div className="space-y-3">
            {result.items.map((item) => (
              <TaskCard key={item.recipient.id} item={item} />
            ))}
          </div>
          <Pagination page={page} totalPages={totalPages} hrefFor={(nextPage) => listHref(status, nextPage)} />
        </>
      )}
    </div>
  );
}
