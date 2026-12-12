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
    return <CoachAccessDenied memberships={memberships} />;
  }

  const supabase = await createServerClient();
  const training = supabase.schema("training");

  const [setsResult, problemsResult, assignmentsResult, submissionsResult] = await Promise.all([
    training
      .from("training_sets")
      .select("id", { count: "exact", head: true })
      .eq("org_id", workspace.org.id)
      .eq("owner_id", workspace.userId),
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

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="我的题单"
          value={setsResult.count ?? 0}
          hint={`${workspace.org.name} 内我创建的题单`}
          icon={<ListChecks className="size-4" />}
        />
        <StatCard
          label="题库题目"
          value={problemsResult.count ?? 0}
          hint="平台统一题库（全部机构共享）"
          icon={<Library className="size-4" />}
        />
        <StatCard
          label="进行中任务"
          value={assignmentsResult.count ?? 0}
          hint="本机构已发布的任务"
          icon={<ClipboardList className="size-4" />}
        />
        <StatCard
          label="待审提交"
          value={submissionsResult.count ?? 0}
          hint="等待教练审核的提交凭证"
          icon={<FileCheck2 className="size-4" />}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>快捷入口</CardTitle>
          <CardDescription>从「题库 → 题单 → 任务」三步完成一次训练分发。</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {QUICK_ACTIONS.map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.href}
                  href={action.href}
                  className="group flex items-start gap-3 rounded-lg border border-border p-3 transition-colors hover:bg-muted/50"
                >
                  <span className="rounded-md bg-primary/10 p-2 text-primary">
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 text-sm font-medium">
                      {action.label}
                      <ArrowRight className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {action.description}
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>训练组装流程</CardTitle>
          <CardDescription>3 分钟组装一份 20 题题单的推荐路径。</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="list-inside list-decimal space-y-1.5 text-sm text-muted-foreground">
            <li>
              在「题库 → 批量导入」粘贴 20 个 OJ 题目链接，解析后确认导入（重复题目自动跳过）。
            </li>
            <li>
              在「题单 → 新建题单」创建草稿，左栏搜索题目并加入分组，中栏调整分组与顺序、设置必做 /
              选做 / 挑战。
            </li>
            <li>右栏「发布版本」后，可以把题单分发到班级任务（任务模块），或提交公开市场上架。</li>
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
