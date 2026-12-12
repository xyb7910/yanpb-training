import { JoinTeam } from "@/features/student/components/join-team";
import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  FileClock,
  History,
  ListTodo,
  Send,
  User,
} from "lucide-react";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  PageHeader,
  StatCard,
} from "@yanpb/ui";
import { getMyMemberships, requireUser } from "@/lib/auth/session";
import { formatDateTime, formatRelative } from "@/lib/format";
import { getStudentOverview } from "@/features/student/queries";
import { ReviewDecisionBadge } from "@/features/student/components/status-badges";
import { TaskCard } from "@/features/student/components/task-card";

export const dynamic = "force-dynamic";

const QUICK_LINKS = [
  {
    href: "/student/tasks",
    label: "我的任务",
    description: "查看待完成与已完成任务",
    icon: ListTodo,
  },
  {
    href: "/student/submissions",
    label: "提交记录",
    description: "查看提交与审核状态",
    icon: Send,
  },
  { href: "/student/history", label: "训练历史", description: "按月查看训练数据", icon: History },
  {
    href: "/student/calendar",
    label: "训练日历",
    description: "按日历查看截止安排",
    icon: CalendarDays,
  },
  { href: "/student/profile", label: "个人资料", description: "维护昵称、简介与头像", icon: User },
];

export default async function StudentHomePage() {
  const { user, profile } = await requireUser();
  const memberships = await getMyMemberships();
  const overview = await getStudentOverview(user.id);
  const displayName = profile?.display_name ?? user.email ?? "同学";

  return (
    <div className="space-y-6">
      <PageHeader
        className="workspace-heading"
        title="训练中心"
        description={`欢迎回来，${displayName}。`}
        breadcrumb={[{ label: "学生端" }, { label: "训练中心" }]}
        actions={
          <Button asChild>
            <Link href="/student/tasks">
              查看全部任务
              <ArrowRight className="size-4" />
            </Link>
          </Button>
        }
      />

      {!memberships.length && (
        <div className="grid gap-4 lg:grid-cols-2">
          <JoinTeam first />
          <Card>
            <CardHeader>
              <CardTitle>我是教练</CardTitle>
              <CardDescription>
                创建自己的机构后，就可以建立班级、邀请学生和分发训练。
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline">
                <Link href="/org/new">
                  创建机构 <ArrowRight />
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {overview.error ? (
        <Alert variant="error" title="数据加载失败">
          {overview.error}
        </Alert>
      ) : null}

      <div className="metric-strip grid grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="待完成任务"
          value={overview.stats.pending}
          hint="进行中 / 待开始的任务"
          icon={<ListTodo className="size-4" />}
        />
        <StatCard
          label="本周截止"
          value={overview.stats.dueThisWeek}
          hint="本周内到期的未完成任务"
          icon={<CalendarClock className="size-4" />}
        />
        <StatCard
          label="已完成任务"
          value={overview.stats.completed}
          hint="全部题目已验证"
          icon={<CheckCircle2 className="size-4" />}
        />
        <StatCard
          label="待审核提交"
          value={overview.stats.pendingReview}
          hint="已登记、等待教练核实"
          icon={<FileClock className="size-4" />}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-2">
            <div>
              <CardTitle>近期任务</CardTitle>
              <CardDescription>最早截止的任务排在前面</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/student/tasks">全部</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {overview.upcoming.length === 0 ? (
              <EmptyState
                icon={<ClipboardCheck className="size-5" />}
                title="暂无待办任务"
                description={
                  memberships.length === 0
                    ? "加入机构并进入班级后，教练分发的任务会显示在这里。"
                    : "教练分发新任务后会出现在这里，去任务列表看看历史任务吧。"
                }
                action={
                  memberships.length === 0 ? (
                    <Button variant="outline" asChild>
                      <Link href="/student/profile">查看我的机构</Link>
                    </Button>
                  ) : (
                    <Button variant="outline" asChild>
                      <Link href="/student/tasks">查看全部任务</Link>
                    </Button>
                  )
                }
              />
            ) : (
              overview.upcoming.map((item) => <TaskCard key={item.assignment.id} item={item} />)
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>最近审核反馈</CardTitle>
            <CardDescription>教练对你提交的审核结果（最新 5 条）</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {overview.recentReviews.length === 0 ? (
              <EmptyState
                title="暂无审核反馈"
                description="登记提交后，教练完成审核会在这里显示结果与评语。"
                action={
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/student/submissions">查看提交记录</Link>
                  </Button>
                }
              />
            ) : (
              overview.recentReviews.map(({ review, itemTitle, assignmentTitle, assignmentId }) => (
                <div
                  key={review.id}
                  className="space-y-1.5 border-b border-border pb-3 last:border-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <ReviewDecisionBadge decision={review.decision} />
                    <span className="text-xs text-muted-foreground">
                      {formatRelative(review.created_at)}
                    </span>
                  </div>
                  <p className="text-sm font-medium">{assignmentTitle ?? "任务已删除"}</p>
                  <p className="text-xs text-muted-foreground">题目：{itemTitle ?? "题目已删除"}</p>
                  <p className="text-xs text-muted-foreground">
                    {review.comment && review.comment.length > 0
                      ? review.comment
                      : "教练未填写评语"}
                  </p>
                  {assignmentId ? (
                    <Link
                      href={`/student/tasks/${assignmentId}`}
                      className="text-xs text-primary hover:underline"
                    >
                      查看任务详情
                    </Link>
                  ) : null}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>快捷入口</CardTitle>
          <CardDescription>常用的学生端功能</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {QUICK_LINKS.map((link) => {
            const Icon = link.icon;
            return (
              <Link
                key={link.href}
                href={link.href}
                className="rounded-lg border border-border p-3 transition-colors hover:border-primary/40 hover:bg-muted/30"
              >
                <Icon className="size-4 text-primary" />
                <p className="mt-2 text-sm font-medium">{link.label}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{link.description}</p>
              </Link>
            );
          })}
        </CardContent>
      </Card>

      {memberships.length > 0 && <JoinTeam first={false} />}
      {overview.upcoming.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          最近一条截止安排：{formatDateTime(overview.upcoming[0]?.assignment.due_at)}（北京时间）
        </p>
      ) : null}
    </div>
  );
}
