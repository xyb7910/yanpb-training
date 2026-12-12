import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileCheck2 } from "lucide-react";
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
} from "@yanpb/ui";
import { formatDateTime } from "@/lib/format";
import { requireUser } from "@/lib/auth/session";
import { getTaskDetail } from "@/features/student/queries";
import { AssignmentStatusBadge, AssignmentTypeBadge, RecipientStatusBadge } from "@/features/student/components/status-badges";
import { TaskItemCard } from "@/features/student/components/task-item-card";
import { getSubmissionAvailability } from "@/features/student/utils";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

export default async function StudentTaskDetailPage({ params }: PageProps) {
  const { id } = await params;
  const { user } = await requireUser();
  const data = await getTaskDetail(user.id, id);

  if (data.error) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="任务详情"
          breadcrumb={[{ label: "学生端", href: "/student/home" }, { label: "我的任务", href: "/student/tasks" }, { label: "任务详情" }]}
        />
        <Alert variant="error" title="任务加载失败">
          {data.error}
        </Alert>
        <Button variant="outline" asChild>
          <Link href="/student/tasks">
            <ArrowLeft className="size-4" />
            返回任务列表
          </Link>
        </Button>
      </div>
    );
  }

  // 非接收人一律 404（不泄露任务是否存在）。
  if (!data.recipient || !data.assignment) notFound();

  const assignment = data.assignment;
  const availability = getSubmissionAvailability(assignment);
  const progress = data.progress;
  const percent = Math.round((progress?.completion_ratio ?? 0) * 100);

  const itemIndexById = new Map(data.items.map((item, index) => [item.id, index + 1]));
  const uncategorized = data.items.filter((item) => !item.section_id);
  const groups = [
    ...(uncategorized.length > 0 ? [{ id: "ungrouped", title: "题目列表", items: uncategorized }] : []),
    ...data.sections.flatMap((section) => {
      const sectionItems = data.items.filter((item) => item.section_id === section.id);
      return sectionItems.length > 0 ? [{ id: section.id, title: section.title, items: sectionItems }] : [];
    }),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={assignment.title}
        description={assignment.description ?? "教练未填写任务说明。"}
        breadcrumb={[
          { label: "学生端", href: "/student/home" },
          { label: "我的任务", href: "/student/tasks" },
          { label: assignment.title },
        ]}
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/student/submissions?task=${assignment.id}`}>
                <FileCheck2 className="size-4" />
                本任务提交记录
              </Link>
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/student/tasks">
                <ArrowLeft className="size-4" />
                返回列表
              </Link>
            </Button>
          </>
        }
      />

      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 pt-5">
          <AssignmentTypeBadge type={assignment.assignment_type} />
          <AssignmentStatusBadge status={assignment.status} />
          <RecipientStatusBadge recipient={data.recipient} assignment={assignment} />
          <Badge variant="outline">开始：{formatDateTime(assignment.start_at)}</Badge>
          <Badge variant="outline">截止：{formatDateTime(assignment.due_at)}</Badge>
          {assignment.due_at && assignment.allow_late ? (
            <Badge variant="warning">
              {assignment.late_until_at
                ? `允许补交至 ${formatDateTime(assignment.late_until_at)}`
                : "逾期后仍可补交"}
            </Badge>
          ) : null}
          {!assignment.allow_late ? <Badge variant="destructive">不允许逾期提交</Badge> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="gap-1">
          <CardTitle>训练进度</CardTitle>
          <CardDescription>进度由教练审核结果自动更新，学生端只读</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              已通过 {progress?.items_accepted ?? 0} / {progress?.items_total ?? data.items.length} 题
            </span>
            <span className="tabular-nums">{percent}%</span>
          </div>
          <Progress value={percent} tone={percent >= 100 ? "success" : "primary"} />
          <p className="text-xs text-muted-foreground">
            {progress && progress.items_pending_review > 0
              ? `另有 ${progress.items_pending_review} 题提交待教练审核。`
              : "没有待审核的提交。"}
            {progress?.last_submission_at ? ` 最近一次提交：${formatDateTime(progress.last_submission_at)}。` : ""}
          </p>
        </CardContent>
      </Card>

      {data.items.length === 0 ? (
        <EmptyState
          title="任务暂无题目"
          description="教练还未把题目加入该任务，请稍后刷新或联系教练。"
          action={
            <Button variant="outline" asChild>
              <Link href="/student/tasks">返回任务列表</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.id} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground">{group.title}</h2>
                <span className="text-xs text-muted-foreground">{group.items.length} 题</span>
              </div>
              <div className="space-y-3">
                {group.items.map((item) => (
                  <TaskItemCard
                    key={item.id}
                    assignmentId={assignment.id}
                    item={item}
                    index={itemIndexById.get(item.id) ?? 0}
                    submissions={data.submissionsByItem.get(item.id) ?? []}
                    reviewsBySubmission={data.reviewsBySubmission}
                    availability={availability}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <Card>
        <CardContent className="pt-5 text-xs text-muted-foreground">
          提示：登记提交只记录 OJ 链接与自报结果，验证状态由教练审核决定；同一提交链接不可重复登记。若题目链接无法打开，请确认 OJ 站点状态或联系教练更新题目链接。
        </CardContent>
      </Card>
    </div>
  );
}
