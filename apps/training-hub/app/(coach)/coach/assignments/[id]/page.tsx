import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, FileCheck2 } from "lucide-react";
import {
  ASSIGNMENT_STATUS_LABELS,
  ASSIGNMENT_STATUS_VARIANTS,
  ASSIGNMENT_TYPE_LABELS,
  ITEM_TYPE_LABELS,
  ITEM_TYPE_VARIANTS,
  OJ_PLATFORM_LABELS,
  RECIPIENT_STATUS_LABELS,
} from "@yanpb/shared-types";
import { isOrgManager } from "@yanpb/auth-helpers";
import {
  Alert,
  Badge,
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@yanpb/ui";
import { getMyMemberships, requireUser } from "@/lib/auth/session";
import { formatDateTime, formatRelative } from "@/lib/format";
import { AssignmentStatusActions } from "@/features/assignments/components/assignment-status-actions";
import { CoachOrgBar, QueryErrorState } from "@/features/assignments/components/states";
import {
  readSearchParam,
  type CoachingOrgContext,
  type SearchParamsInput,
} from "@/features/assignments/org-context";
import {
  loadAssignmentDetail,
  sectionTitleMap,
  summarizeAssignment,
  summarizeClassCompletion,
  summarizeItemStats,
} from "@/features/assignments/queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "任务详情" };

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParamsInput>;
};

export default async function AssignmentDetailPage({ params, searchParams }: PageProps) {
  await requireUser();
  const { id } = await params;
  const sp = await searchParams;

  const loaded = await loadAssignmentDetail(id);
  if ("error" in loaded) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="任务详情"
          breadcrumb={[{ label: "训练任务", href: "/coach/assignments" }, { label: "详情" }]}
        />
        <QueryErrorState message={loaded.error} backHref="/coach/assignments" />
      </div>
    );
  }
  if (!loaded.data) notFound();

  const data = loaded.data;
  const assignment = data.assignment;

  const memberships = await getMyMemberships();
  const membership = memberships.find((item) => item.orgId === assignment.org_id);
  // 非本机构成员（理论上 RLS 已过滤）统一 404，避免泄露任务存在性。
  if (!membership) notFound();

  const ctx: CoachingOrgContext = {
    membership,
    role: membership.role,
    options: memberships.filter((item) => isOrgManager(item.role)),
    canManage: isOrgManager(membership.role),
  };

  const stats = summarizeAssignment(data);
  const classCompletion = summarizeClassCompletion(data);
  const itemStats = summarizeItemStats(data);
  const sectionTitles = sectionTitleMap(data.sections);
  const relationLabel = (targetType: "class" | "student") =>
    targetType === "class" ? "班级" : "指定学生";
  const publishFailed = readSearchParam(sp, "publish") === "failed";

  return (
    <div className="space-y-5">
      <PageHeader
        title={assignment.title}
        description={assignment.description ?? "暂无任务说明"}
        breadcrumb={[
          { label: "教练工作台" },
          { label: "训练任务", href: `/coach/assignments?org=${membership.orgId}` },
          { label: "任务详情" },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" asChild>
              <Link href={`/coach/assignments?org=${membership.orgId}`}>
                <ArrowLeft className="size-4" />
                返回列表
              </Link>
            </Button>
            <Button asChild>
              <Link href={`/coach/submissions?org=${membership.orgId}&assignment=${assignment.id}`}>
                <FileCheck2 className="size-4" />
                审核队列
              </Link>
            </Button>
          </div>
        }
      />
      <CoachOrgBar ctx={ctx} basePath="/coach/assignments" />

      {publishFailed ? (
        <Alert variant="warning" title="任务已创建为草稿，但自动发布失败">
          请检查任务目标与时间设置后，在下方操作区手动点击「发布任务」。若仍失败，请查看浏览器控制台或联系管理员。
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={ASSIGNMENT_STATUS_VARIANTS[assignment.status]}>
              {ASSIGNMENT_STATUS_LABELS[assignment.status]}
            </Badge>
            <Badge variant="outline">{ASSIGNMENT_TYPE_LABELS[assignment.assignment_type]}</Badge>
            <span className="text-xs text-muted-foreground">
              创建于 {formatRelative(assignment.created_at)}
            </span>
          </div>
          <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <MetaItem label="开始时间" value={formatDateTime(assignment.start_at)} />
            <MetaItem label="截止时间" value={formatDateTime(assignment.due_at)} />
            <MetaItem
              label="逾期规则"
              value={
                assignment.allow_late
                  ? assignment.late_until_at
                    ? `允许，最晚 ${formatDateTime(assignment.late_until_at)}`
                    : "允许，不限制逾期截止"
                  : "不允许逾期提交"
              }
            />
            <MetaItem label="发布时间" value={formatDateTime(assignment.published_at)} />
          </div>
        </CardHeader>
        <CardContent>
          <AssignmentStatusActions
            assignmentId={assignment.id}
            status={assignment.status}
            canManage={ctx.canManage}
          />
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="接收人数" value={stats.recipientTotal} hint="已按学生去重" />
        <StatCard
          label="已完成"
          value={`${stats.completed} / ${stats.recipientTotal}`}
          hint={`完成率 ${stats.completionPercent}%`}
        />
        <StatCard label="待审提交" value={stats.pendingReview} hint="进入审核队列的提交数" />
        <StatCard label="逾期接收人" value={stats.overdue} hint={`进行中 ${stats.inProgress} 人`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>发布目标快照</CardTitle>
            <CardDescription>
              发布时的班级名 / 学生名快照，源名称变更不影响历史记录。
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.targets.length === 0 ? (
              <EmptyState
                title="还没有发布目标"
                description="创建任务时未选择发布对象；请新建任务并至少选择一个班级或指定学生。"
                className="py-8"
              />
            ) : (
              <ul className="divide-y divide-border">
                {data.targets.map((target) => (
                  <li
                    key={target.id}
                    className="flex items-center justify-between gap-3 py-2 text-sm"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Badge variant={target.target_type === "class" ? "default" : "secondary"}>
                        {relationLabel(target.target_type)}
                      </Badge>
                      <span className="truncate">{target.target_label}</span>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {target.member_count_snapshot !== null
                        ? `${target.member_count_snapshot} 人`
                        : "—"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>按班级完成率</CardTitle>
            <CardDescription>
              来源：assignment_recipient_sources + assignment_recipients 状态。
            </CardDescription>
          </CardHeader>
          <CardContent>
            {classCompletion.length === 0 ? (
              <EmptyState
                title="暂无班级完成数据"
                description="任务未发布，或发布对象仅包含指定学生。"
                className="py-8"
              />
            ) : (
              <ul className="space-y-3">
                {classCompletion.map((row) => (
                  <li key={row.classId} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">{row.className}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {row.completedCount} / {row.studentCount} 人 · {row.completionPercent}%
                      </span>
                    </div>
                    <Progress
                      value={row.completionPercent}
                      tone={
                        row.completionPercent >= 100
                          ? "success"
                          : row.completionPercent >= 50
                            ? "primary"
                            : "warning"
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>题目快照</CardTitle>
          <CardDescription>
            发布时快照的题目内容；来源题单改版不会影响已发布任务。共 {data.items.length} 题、
            {data.sections.length} 个分组。
          </CardDescription>
        </CardHeader>
        <CardContent>
          {itemStats.length === 0 ? (
            <EmptyState
              title="任务还没有题目"
              description="创建任务时必须从已发布的题单版本快照题目；若此任务为空，请检查来源版本是否发布了题目。"
              className="py-8"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">序号</TableHead>
                  <TableHead>分组</TableHead>
                  <TableHead>题目</TableHead>
                  <TableHead>类型</TableHead>
                  <TableHead className="min-w-36">提交 / 完成</TableHead>
                  <TableHead>完成率</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {itemStats.map((row, index) => (
                  <TableRow key={row.item.id}>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">
                      {index + 1}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {row.item.section_id
                        ? (sectionTitles.get(row.item.section_id) ?? "—")
                        : "未分组"}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-medium">{row.item.title_snapshot}</span>
                        <span className="text-xs text-muted-foreground">
                          {OJ_PLATFORM_LABELS[row.item.platform_key_snapshot] ??
                            row.item.platform_key_snapshot}{" "}
                          · {row.item.external_id_snapshot}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={ITEM_TYPE_VARIANTS[row.item.item_type]}>
                        {ITEM_TYPE_LABELS[row.item.item_type]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">
                      提交 {row.submittedStudents} 人 / 完成 {row.verifiedStudents} 人
                    </TableCell>
                    <TableCell className="w-32">
                      <Progress
                        value={row.completionPercent}
                        tone={row.completionPercent >= 100 ? "success" : "primary"}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            学生提交记录见
            <Link
              href={`/coach/submissions?org=${membership.orgId}&assignment=${assignment.id}`}
              className="mx-1 inline-flex items-center gap-0.5 text-primary hover:underline"
            >
              审核队列
              <ExternalLink className="size-3" />
            </Link>
            ；接收人状态：{data.recipients.length} 条（去重后）。
          </p>
        </CardContent>
      </Card>

      {data.recipients.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>接收人状态分布</CardTitle>
            <CardDescription>同一学生跨多个目标班级只存在一条接收记录。</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {(
                [
                  ["assigned", "待开始"],
                  ["in_progress", "进行中"],
                  ["completed", "已完成"],
                  ["overdue", "已逾期"],
                  ["exempt", "已豁免"],
                ] as const
              ).map(([status, label]) => {
                const count = data.recipients.filter(
                  (recipient) => recipient.status === status,
                ).length;
                return (
                  <div key={status} className="rounded-md border border-border bg-muted/20 p-3">
                    <p className="text-xs text-muted-foreground">
                      {RECIPIENT_STATUS_LABELS[status] ?? label}
                    </p>
                    <p className="mt-1 text-xl font-semibold tabular-nums">{count}</p>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function MetaItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm">{value}</p>
    </div>
  );
}
