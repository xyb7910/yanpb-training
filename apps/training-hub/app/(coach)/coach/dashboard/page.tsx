import { redirect } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowRight,
  ClipboardList,
  FileCheck2,
  Library,
  ListChecks,
  Plus,
  Upload,
} from "lucide-react";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  StatCard,
} from "@yanpb/ui";
import { CoachAccessDenied } from "@/features/problems/components/access-denied";
import { getCoachWorkspace } from "@/features/problems/lib/coach-context";
import { logServerError, toUserMessage } from "@/lib/errors";
import { getMyMemberships } from "@/lib/auth/session";
import { createServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "教练概览" };

const QUICK_ACTIONS = [
  { href: "/coach/problems/new", label: "录入题目", description: "手动录入单道题目", icon: Plus },
  {
    href: "/coach/problems/import",
    label: "批量导入",
    description: "粘贴 OJ 链接批量入库",
    icon: Upload,
  },
  {
    href: "/coach/training-sets/create",
    label: "新建题单",
    description: "创建草稿版本题单",
    icon: ListChecks,
  },
  { href: "/coach/problems", label: "浏览题库", description: "搜索与筛选统一题库", icon: Library },
  {
    href: "/coach/assignments",
    label: "任务管理",
    description: "分发与查看训练任务",
    icon: ClipboardList,
  },
  {
    href: "/coach/submissions",
    label: "提交审核",
    description: "审核学生提交凭证",
    icon: FileCheck2,
  },
] as const;

export default async function CoachDashboardPage() {
  const workspace = await getCoachWorkspace();
  if (!workspace) {
    const memberships = await getMyMemberships();
    if (memberships.some((m) => m.role === "assistant")) redirect("/coach/submissions");
    return <CoachAccessDenied memberships={memberships} />;
  }

  const supabase = await createServerClient();
  const training = supabase.schema("training");

  const [setsResult, problemsResult, assignmentsResult, submissionsResult] = await Promise.all([
    training
      .from("training_sets")
      .select("id", { count: "exact", head: true })
      .eq("org_id", workspace.org.id)
      .eq("owner_id", workspace.userId)
      .eq("status", "active"),
    training.from("problems").select("id", { count: "exact", head: true }),
    training
      .from("assignments")
      .select("id", { count: "exact", head: true })
      .eq("org_id", workspace.org.id)
      .eq("status", "published"),
    training
      .from("student_submissions")
      .select("id", { count: "exact", head: true })
      .eq("org_id", workspace.org.id)
      .eq("status", "pending_review"),
  ]);

  const firstError =
    setsResult.error ??
    problemsResult.error ??
    assignmentsResult.error ??
    submissionsResult.error ??
    null;
  if (firstError) logServerError("coach.dashboard", firstError);

  return (
    <div className="space-y-6">
      <PageHeader
        className="workspace-heading"
        title="教练概览"
        description={`当前机构：${workspace.org.name} · 角色：${
          workspace.role === "owner"
            ? "机构所有者"
            : workspace.role === "admin"
              ? "机构管理员"
              : "教练"
        }`}
        breadcrumb={[{ label: "教练工作台", href: "/coach/dashboard" }, { label: "概览" }]}
        actions={
          <Button asChild>
            <Link href="/coach/training-sets/create">
              <Plus className="size-4" />
              新建题单
            </Link>
          </Button>
        }
      />

      {firstError ? (
        <Alert variant="error" title="部分统计加载失败">
          {toUserMessage(firstError)}
        </Alert>
      ) : null}

      <div className="metric-strip grid grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="我的题单"
          value={setsResult.count ?? "—"}
          hint={`${workspace.org.name} 内我创建的题单`}
          icon={<ListChecks className="size-4" />}
        />
        <StatCard
          label="题库题目"
          value={problemsResult.count ?? "—"}
          hint="平台统一题库（全部机构共享）"
          icon={<Library className="size-4" />}
        />
        <StatCard
          label="进行中任务"
          value={assignmentsResult.count ?? "—"}
          hint="本机构已发布的任务"
          icon={<ClipboardList className="size-4" />}
        />
        <StatCard
          label="待审提交"
          value={submissionsResult.count ?? "—"}
          hint="等待教练审核的提交凭证"
          icon={<FileCheck2 className="size-4" />}
        />
      </div>

      {submissionsResult.count ? (
        <Link
          href={`/coach/submissions?org=${workspace.org.id}&status=pending_review`}
          className="flex items-center justify-between gap-4 rounded-lg border border-primary/30 bg-primary/10 p-5 font-medium text-primary hover:underline"
        >
          <span>{submissionsResult.count} 条提交等待审核</span>
          <span className="inline-flex shrink-0 items-center gap-2 text-sm">
            去审核 <ArrowRight className="size-4" />
          </span>
        </Link>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>快捷入口</CardTitle>
          <CardDescription>导入题目，创建并发布题单，再到任务管理分发给班级。</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {QUICK_ACTIONS.map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.href}
                  href={action.href}
                  className="group flex items-center gap-4 rounded-lg p-4 transition-colors hover:bg-muted"
                >
                  <span className="rounded-lg bg-primary/10 p-3 text-primary">
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 text-sm font-medium">
                      {action.label}
                      <ArrowRight className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                    </span>
                    <span className="mt-1 block text-sm text-muted-foreground">
                      {action.description}
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
