import Link from "next/link";
import { ExternalLink, FileClock, X } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  PageHeader,
  Pagination,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@yanpb/ui";
import { PAGE_SIZE } from "@yanpb/shared-types";
import { pageSchema } from "@yanpb/shared-validation";
import { requireUser } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import { getMyAssignmentBrief, getMySubmissions } from "@/features/student/queries";
import { FilterTabs, type FilterTab } from "@/features/student/components/filter-tabs";
import {
  ReviewDecisionBadge,
  SubmissionStatusBadge,
  platformLabel,
  selfReportedLabel,
} from "@/features/student/components/status-badges";
import {
  SUBMISSION_STATUS_FILTERS,
  SUBMISSION_STATUS_FILTER_LABELS,
  isUuid,
  parseSubmissionStatusFilter,
  type SubmissionStatusFilter,
} from "@/features/student/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "提交记录" };

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function listHref(status: SubmissionStatusFilter, taskId: string | null, page: number): string {
  const params = new URLSearchParams();
  if (status !== "all") params.set("status", status);
  if (taskId) params.set("task", taskId);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/student/submissions?${query}` : "/student/submissions";
}

export default async function StudentSubmissionsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const status = parseSubmissionStatusFilter(params.status);
  const rawTask = Array.isArray(params.task) ? params.task[0] : params.task;
  const taskId = rawTask && isUuid(rawTask) ? rawTask : null;
  const pageParsed = pageSchema.safeParse(params.page);
  const page = pageParsed.success ? pageParsed.data : 1;

  const { user } = await requireUser();
  const [result, taskBrief] = await Promise.all([
    getMySubmissions(user.id, { status, taskId, page }),
    taskId
      ? getMyAssignmentBrief(user.id, taskId)
      : Promise.resolve({ recipient: null, assignment: null }),
  ]);
  const totalPages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));

  const tabs: FilterTab[] = SUBMISSION_STATUS_FILTERS.map((value) => ({
    value,
    label: SUBMISSION_STATUS_FILTER_LABELS[value],
    href: listHref(value, taskId, 1),
    active: value === status,
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        title="提交记录"
        description="你登记的全部 OJ 提交凭证与审核状态。验证状态由教练核实 OJ 结果后更新，学生端只读。"
        breadcrumb={[{ label: "学生端", href: "/student/home" }, { label: "提交记录" }]}
        actions={
          <Button variant="outline" asChild>
            <Link href="/student/tasks">我的任务</Link>
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <FilterTabs tabs={tabs} ariaLabel="提交状态筛选" />
        {taskId ? (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>
              任务筛选：
              <span className="text-foreground">{taskBrief.assignment?.title ?? "未知任务"}</span>
            </span>
            <Link
              href={listHref(status, null, 1)}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 hover:bg-muted hover:text-foreground"
            >
              <X className="size-3" />
              清除
            </Link>
          </div>
        ) : null}
      </div>

      {result.error ? (
        <Alert variant="error" title="提交记录加载失败">
          {result.error}
        </Alert>
      ) : null}

      {result.items.length === 0 ? (
        <EmptyState
          icon={<FileClock className="size-5" />}
          title={result.error ? "暂时无法显示提交记录" : "暂无提交记录"}
          description={
            status === "all" && !taskId
              ? "在任务详情页完成题目后，把 OJ 提交记录链接登记进来，这里会显示提交与审核结果。"
              : "当前筛选条件下没有提交记录，试试切换状态或清除任务筛选。"
          }
          action={
            <Button variant="outline" asChild>
              <Link href="/student/tasks">去任务列表</Link>
            </Button>
          }
        />
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            共 {result.total} 条提交 · 第 {page} / {totalPages} 页
          </p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-52">题目</TableHead>
                <TableHead className="min-w-40">任务</TableHead>
                <TableHead className="whitespace-nowrap">提交时间</TableHead>
                <TableHead className="whitespace-nowrap">自报结果</TableHead>
                <TableHead className="whitespace-nowrap">验证状态</TableHead>
                <TableHead className="min-w-52">审核意见</TableHead>
                <TableHead className="whitespace-nowrap">凭证</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.items.map(({ submission, item, assignment, latestReview }) => (
                <TableRow key={submission.id}>
                  <TableCell>
                    <div className="space-y-0.5">
                      <p className="font-medium">{item?.title_snapshot ?? "题目已删除"}</p>
                      <p className="text-xs text-muted-foreground">
                        {item
                          ? `${platformLabel(item.platform_key_snapshot)} · ${item.external_id_snapshot}`
                          : "—"}
                        {submission.submission_external_id
                          ? ` · 提交编号 ${submission.submission_external_id}`
                          : ""}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell>
                    {assignment ? (
                      <Link
                        href={`/student/tasks/${assignment.id}#problem-${submission.assignment_item_id}`}
                        className="text-primary hover:underline"
                      >
                        {assignment.title}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">任务已删除</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateTime(submission.submitted_at)}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {selfReportedLabel(submission.self_reported_result)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <SubmissionStatusBadge status={submission.status} />
                  </TableCell>
                  <TableCell>
                    {latestReview ? (
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <ReviewDecisionBadge decision={latestReview.decision} />
                          <span className="text-xs text-muted-foreground">
                            {formatDateTime(latestReview.created_at)}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {latestReview.comment && latestReview.comment.length > 0
                            ? latestReview.comment
                            : "教练未填写评语"}
                        </p>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">待教练审核</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <a
                      href={submission.submission_url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      打开
                      <ExternalLink className="size-3" />
                    </a>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pagination
            page={page}
            totalPages={totalPages}
            hrefFor={(nextPage) => listHref(status, taskId, nextPage)}
          />
        </>
      )}
    </div>
  );
}
