import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Trophy } from "lucide-react";
import {
  ASSIGNMENT_STATUS_LABELS,
  ASSIGNMENT_STATUS_VARIANTS,
  RECIPIENT_STATUS_LABELS,
  SCOREBOARD_VISIBILITY_LABELS,
  SCORING_MODE_LABELS,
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
  PageHeader,
  StatCard,
} from "@yanpb/ui";
import { getMyMemberships, requireUser } from "@/lib/auth/session";
import { formatDateTime, formatDuration } from "@/lib/format";
import { DonutStat, ProgressBarList } from "@/components/charts";
import { readSearchParam, type ContestOrgContext, type SearchParamsInput } from "@/features/contests/org-context";
import {
  buildScoreDistribution,
  countRecipientStatus,
  loadContestDetail,
  percent,
  summarizeContestItems,
} from "@/features/contests/queries";
import {
  CONTEST_PHASE_LABELS,
  CONTEST_PHASE_VARIANTS,
  contestPhase,
  contestWindowPhase,
  formatContestClock,
} from "@/features/contests/status";
import { CoachOrgBar, QueryErrorState, SectionHeading } from "@/features/contests/components/states";
import { ContestCountdown } from "@/features/contests/components/contest-countdown";
import { ContestWorkbenchActions } from "@/features/contests/components/contest-actions";
import { ContestScoreboard } from "@/features/contests/components/contest-scoreboard";
import { ContestParticipants } from "@/features/contests/components/contest-participants";
import { ContestSubmissions } from "@/features/contests/components/contest-submissions";
import { ContestReview } from "@/features/contests/components/contest-review";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "比赛工作台" };

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParamsInput>;
};

export default async function ContestWorkbenchPage({ params, searchParams }: PageProps) {
  await requireUser();
  const { id } = await params;
  const sp = await searchParams;

  const loaded = await loadContestDetail(id);
  if ("error" in loaded) {
    return (
      <div className="space-y-4">
        <PageHeader title="比赛工作台" breadcrumb={[{ label: "模拟赛", href: "/coach/contests" }, { label: "工作台" }]} />
        <QueryErrorState message={loaded.error} backHref="/coach/contests" />
      </div>
    );
  }
  if (!loaded.data) notFound();

  const data = loaded.data;
  const assignment = data.assignment;
  const config = data.config;

  const memberships = await getMyMemberships();
  const membership = memberships.find((item) => item.orgId === assignment.org_id);
  // 非本机构成员（理论上 RLS 已过滤）统一 404，避免泄露比赛存在性。
  if (!membership) notFound();

  const ctx: ContestOrgContext = {
    membership,
    role: membership.role,
    options: memberships.filter((item) => isOrgManager(item.role)),
    canManage: isOrgManager(membership.role),
  };
  const orgId = membership.orgId;

  const phase = contestPhase(assignment);
  const windowPhase = contestWindowPhase(assignment);
  const statusCounts = countRecipientStatus(data.recipients);
  const itemStats = summarizeContestItems(data);
  const distribution = buildScoreDistribution(data.scoreboard);
  const scoreConfirmedAt = config?.score_confirmed_at ?? null;
  const publishFailed = readSearchParam(sp, "publish") === "failed";
  const configFailed = readSearchParam(sp, "config") === "failed";
  const pendingReview = data.submissions.filter((submission) => submission.status === "pending_review").length;

  return (
    <div className="space-y-5">
      <PageHeader
        title={assignment.title}
        description={assignment.description ?? "暂无比赛说明"}
        breadcrumb={[
          { label: "教练工作台" },
          { label: "模拟赛", href: `/coach/contests?org=${orgId}` },
          { label: "工作台" },
        ]}
        actions={
          <Button variant="outline" asChild>
            <Link href={`/coach/contests?org=${orgId}`}>
              <ArrowLeft className="size-4" />
              返回列表
            </Link>
          </Button>
        }
      />
      <CoachOrgBar ctx={ctx} basePath="/coach/contests" />

      {publishFailed ? (
        <Alert variant="warning" title="比赛已创建为草稿，但自动发布失败">
          请检查比赛时间与参赛班级后，在下方操作区手动点击「发布比赛」。若仍失败，请查看服务端日志或联系管理员。
        </Alert>
      ) : null}
      {configFailed ? (
        <Alert variant="error" title="比赛配置写入失败">
          比赛已创建，但 contest_configs 写入失败，比赛无法正常发布。请重新创建比赛，或联系管理员检查数据库迁移。
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={CONTEST_PHASE_VARIANTS[phase]}>{CONTEST_PHASE_LABELS[phase]}</Badge>
            <Badge variant={ASSIGNMENT_STATUS_VARIANTS[assignment.status]}>
              {ASSIGNMENT_STATUS_LABELS[assignment.status]}
            </Badge>
            {config ? <Badge variant="outline">{SCORING_MODE_LABELS[config.scoring_mode]}</Badge> : null}
            {config ? (
              <Badge variant="outline">榜单：{SCOREBOARD_VISIBILITY_LABELS[config.scoreboard_visibility]}</Badge>
            ) : null}
            {scoreConfirmedAt ? <Badge variant="success">成绩已确认</Badge> : null}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-md border border-border bg-muted/20 p-3">
              <ContestCountdown
                startAt={assignment.start_at}
                dueAt={assignment.due_at}
                phase={windowPhase}
              />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:col-span-2">
              <MetaItem label="开始时间" value={formatDateTime(assignment.start_at)} />
              <MetaItem label="结束时间" value={formatDateTime(assignment.due_at)} />
              <MetaItem
                label="比赛时长"
                value={config ? formatDuration(config.duration_seconds) : "配置缺失"}
                hint={config ? formatContestClock(config.duration_seconds) : undefined}
              />
              <MetaItem label="ICPC 罚时" value={config ? formatDuration(config.penalty_seconds) : "—"} />
              <MetaItem
                label="榜单冻结"
                value={config ? (config.freeze_seconds > 0 ? `结束前 ${formatDuration(config.freeze_seconds)}` : "不冻结") : "—"}
              />
              <MetaItem label="发布对象" value={`${data.recipients.length} 名参赛学生`} />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <ContestWorkbenchActions
            assignmentId={assignment.id}
            status={assignment.status}
            canManage={ctx.canManage}
            scoreConfirmedAt={scoreConfirmedAt}
            lastFreezeAt={data.lastFreezeAt}
          />
          {config?.rules_md ? (
            <div className="rounded-md border border-border bg-muted/20 p-3">
              <p className="mb-1 text-xs font-medium text-muted-foreground">比赛规则</p>
              <p className="text-sm whitespace-pre-wrap text-muted-foreground">{config.rules_md}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid gap-3 sm:grid-cols-2">
          <StatCard label="参赛人数" value={data.recipients.length} hint="按学生去重后的接收人" />
          <StatCard label="提交记录" value={data.submissions.length} hint={pendingReview > 0 ? `${pendingReview} 条待审核` : "全部已处理"} />
          <StatCard label="暂定榜单人数" value={data.scoreboard.length} hint={data.scoreboardSource === "view" ? "来源：榜单视图" : "来源：提交聚合（回退）"} />
          <StatCard label="题目数" value={data.items.length} hint={`${data.sections.length} 个分组`} />
        </div>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">参赛完成度</CardTitle>
            <CardDescription>已完成接收人 / 全部参赛学生</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-center gap-6">
            <DonutStat
              percent={percent(statusCounts.completed, data.recipients.length)}
              label={`${percent(statusCounts.completed, data.recipients.length)}%`}
              caption={`${statusCounts.completed} / ${data.recipients.length} 人完成`}
              tone={statusCounts.completed === data.recipients.length && data.recipients.length > 0 ? "success" : "primary"}
            />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <SectionHeading
            title="参赛状态分布"
            description="接收人状态由提交与审核自动维护；同一学生跨班只保留一条记录。"
          />
        </CardHeader>
        <CardContent>
          {data.recipients.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">发布后生成参赛名单。</p>
          ) : (
            <ProgressBarList
              items={Object.entries(statusCounts).map(([status, count]) => ({
                label: RECIPIENT_STATUS_LABELS[status as keyof typeof RECIPIENT_STATUS_LABELS],
                value: count,
                hint: `${count} 人`,
                tone: status === "completed" ? "success" : status === "overdue" ? "destructive" : "primary",
              }))}
              max={data.recipients.length}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <SectionHeading
            title="暂定排行榜"
            description={
              data.scoreboardSource === "view"
                ? "分数与罚时来自成绩事件聚合（append-only）；教练确认成绩后成为最终榜单。"
                : "榜单视图不可用，以下为已审核提交的临时聚合。"
            }
          />
        </CardHeader>
        <CardContent>
          <ContestScoreboard
            rows={data.scoreboard}
            itemCount={data.items.length}
            source={data.scoreboardSource}
            error={data.scoreboardError}
          />
        </CardContent>
      </Card>

      <ContestReview itemStats={itemStats} distribution={distribution} participantCount={data.recipients.length} />

      <Card>
        <CardHeader>
          <SectionHeading title="参赛名单" description={`共 ${data.recipients.length} 名学生（assignment_recipients + profiles 分步查询）。`} />
        </CardHeader>
        <CardContent>
          <ContestParticipants recipients={data.recipients} studentNames={data.studentNames} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <SectionHeading
            title="提交记录"
            description="学生登记的外部 OJ 提交凭证；教练审核通过后计入暂定榜单。"
            actions={
              pendingReview > 0 ? <Badge variant="warning">{pendingReview} 条待审核</Badge> : undefined
            }
          />
        </CardHeader>
        <CardContent>
          <ContestSubmissions
            submissions={data.submissions}
            items={data.items}
            studentNames={data.studentNames}
            limitNote={
              data.submissions.length >= 300
                ? "仅显示最近 300 条提交；完整列表请在审核队列中查看。"
                : undefined
            }
          />
        </CardContent>
      </Card>

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Trophy className="size-3.5" />
        模拟赛成绩与日常训练分开统计；本页数据全部来自真实数据库查询。
      </p>
    </div>
  );
}

function MetaItem({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm">{value}</p>
      {hint ? <p className="text-[11px] text-muted-foreground tabular-nums">{hint}</p> : null}
    </div>
  );
}
