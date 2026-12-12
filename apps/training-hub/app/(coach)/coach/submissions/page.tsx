import { redirect } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheck, FileCheck2 } from "lucide-react";
import { PAGE_SIZE, SUBMISSION_STATUSES, type SubmissionStatusName } from "@yanpb/shared-types";
import { Button, EmptyState, PageHeader, Pagination, StatCard } from "@yanpb/ui";
import { requireUser } from "@/lib/auth/session";
import {
  buildQueryString,
  isReviewerRole,
  readPageParam,
  readSearchParam,
  resolveCoachingOrg,
  type SearchParamsInput,
} from "@/features/assignments/org-context";
import {
  CoachOrgBar,
  NoCoachingOrgState,
  QueryErrorState,
} from "@/features/assignments/components/states";
import { getNotifications } from "@/features/notifications/get-notifications";
import { NotificationBell } from "@/features/notifications/notification-bell";
import { loadSubmissionQueue } from "@/features/submissions/queries";
import { SubmissionsFilter } from "@/features/submissions/components/submissions-filter";
import { ReviewQueue } from "@/features/submissions/components/review-queue";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "提交审核" };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PageProps = {
  searchParams: Promise<SearchParamsInput>;
};

export default async function CoachSubmissionsPage({ searchParams }: PageProps) {
  const { user } = await requireUser();
  const sp = await searchParams;

  const ctx = await resolveCoachingOrg({
    orgParam: readSearchParam(sp, "org"),
    allowAssistant: true,
  });
  if (!ctx) {
    return (
      <div className="space-y-4">
        <PageHeader title="提交审核" description="审核学生登记的外部 OJ 提交凭证，更新训练进度。" />
        <NoCoachingOrgState />
      </div>
    );
  }

  const orgId = ctx.membership.orgId;
  const page = readPageParam(sp);
  const statusParam = readSearchParam(sp, "status");
  const status: SubmissionStatusName | undefined =
    statusParam === "all"
      ? undefined
      : (SUBMISSION_STATUSES.find((value) => value === statusParam) ?? "pending_review");

  const assignmentParam = readSearchParam(sp, "assignment");
  const assignmentId =
    assignmentParam && UUID_PATTERN.test(assignmentParam) ? assignmentParam : undefined;
  const classParam = readSearchParam(sp, "class");
  const classId = classParam && UUID_PATTERN.test(classParam) ? classParam : undefined;
  const q = readSearchParam(sp, "q")?.trim() ?? "";

  const [notifications, loaded] = await Promise.all([
    getNotifications(),
    loadSubmissionQueue({
      orgId,
      reviewerId: user.id,
      status,
      assignmentId,
      classId,
      studentQuery: q || undefined,
      page,
    }),
  ]);

  const filterQuery = {
    org: orgId,
    status: statusParam === "all" ? "all" : status,
    assignment: assignmentId,
    class: classId,
    q: q || undefined,
  };
  if ("data" in loaded && page > 1 && loaded.data.rows.length === 0) {
    const last = Math.max(1, Math.ceil(loaded.data.total / PAGE_SIZE));
    if (last < page)
      redirect(`/coach/submissions${buildQueryString({ ...filterQuery, page: last })}`);
  }
  const hasFilter = Boolean(
    assignmentId || classId || q || statusParam === "all" || status !== "pending_review",
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="提交审核"
        description="审核学生登记的外部 OJ 提交凭证；审核通过后训练进度自动更新。"
        breadcrumb={[{ label: "教练工作台" }, { label: "提交审核" }]}
        actions={
          <div className="flex items-center gap-2">
            <NotificationBell
              items={notifications.items}
              unreadCount={notifications.unreadCount}
              error={notifications.error}
            />
            {ctx.canManage && (
              <Button variant="outline" asChild>
                <Link href={`/coach/assignments?org=${orgId}`}>
                  <ClipboardCheck className="size-4" />
                  训练任务
                </Link>
              </Button>
            )}
          </div>
        }
      />
      <CoachOrgBar ctx={ctx} basePath="/coach/submissions" />

      {"error" in loaded ? (
        <QueryErrorState
          title="审核队列加载失败"
          message={loaded.error}
          backHref={`/coach/submissions?org=${orgId}`}
          backLabel="重新加载"
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="待审核提交"
              value={loaded.data.stats.pending}
              hint="权限范围内的待审提交"
            />
            <StatCard
              label="今日已审"
              value={loaded.data.stats.reviewedToday}
              hint="我的审核记录（北京时间）"
            />
            <StatCard
              label="我的审核通过率"
              value={loaded.data.stats.passRate === null ? "—" : `${loaded.data.stats.passRate}%`}
              hint={
                loaded.data.stats.reviewedTotal > 0
                  ? `通过 ${loaded.data.stats.acceptedTotal} / 共 ${loaded.data.stats.reviewedTotal} 条`
                  : "还没有审核记录"
              }
            />
            <StatCard label="当前筛选结果" value={loaded.data.total} hint="队列条目数" />
          </div>

          <SubmissionsFilter
            orgId={orgId}
            initial={{
              status: statusParam === "all" ? "all" : status,
              assignmentId,
              classId,
              q: q || undefined,
            }}
            options={loaded.data.filterOptions}
          />

          {loaded.data.rows.length === 0 ? (
            <EmptyState
              icon={<FileCheck2 className="size-5" />}
              title={hasFilter ? "当前筛选下没有提交" : "没有待审核的提交"}
              description={
                hasFilter
                  ? "试试切换状态或清空筛选条件。"
                  : "学生登记外部 OJ 提交凭证后，会出现在这里等待教练审核。"
              }
              action={
                hasFilter ? (
                  <Button variant="outline" asChild>
                    <Link href={`/coach/submissions?org=${orgId}`}>重置筛选</Link>
                  </Button>
                ) : (
                  <Button variant="outline" asChild>
                    <Link href={`/coach/submissions?org=${orgId}&status=all`}>查看全部提交</Link>
                  </Button>
                )
              }
            />
          ) : (
            <>
              <ReviewQueue rows={loaded.data.rows} canReview={isReviewerRole(ctx.role)} />
              <Pagination
                page={loaded.data.page}
                totalPages={Math.max(1, Math.ceil(loaded.data.total / PAGE_SIZE))}
                hrefFor={(nextPage) =>
                  `/coach/submissions${buildQueryString({ ...filterQuery, page: nextPage })}`
                }
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
