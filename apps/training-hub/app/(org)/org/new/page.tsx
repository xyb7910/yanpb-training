import type { Metadata } from "next";
import Link from "next/link";
import { Building2, ShieldCheck, Ticket, Users } from "lucide-react";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
} from "@yanpb/ui";
import { Brand } from "@/components/shell/brand";
import { hasSupabaseEnv } from "@/lib/env";
import { getMyMemberships, requireUser } from "@/lib/auth/session";
import { CreateOrganizationForm } from "@/features/orgs/components/create-organization-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "创建机构" };

const TIPS = [
  {
    icon: ShieldCheck,
    title: "你将成为机构所有者",
    description: "创建后自动成为 owner，可转移所有权、管理成员与班级，所有敏感操作写入审计日志。",
  },
  {
    icon: Users,
    title: "先邀请教练与学生",
    description: "成员通过邀请码加入机构；教练再被加入班级后即可接收训练任务。",
  },
  {
    icon: Ticket,
    title: "班级与邀请码随时可建",
    description: "机构标识（slug）创建后用于成员访问地址，建议先用机构英文缩写。",
  },
];

export default async function NewOrganizationPage() {
  if (!hasSupabaseEnv()) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-2xl items-center px-4 py-12">
        <Alert variant="warning" title="尚未配置数据库连接">
          请在 apps/training-hub 下创建 .env.local 并填写 NEXT_PUBLIC_SUPABASE_URL 与
          NEXT_PUBLIC_SUPABASE_ANON_KEY 后重启开发服务器。
        </Alert>
      </div>
    );
  }

  const session = await requireUser();
  const memberships = await getMyMemberships();
  const backHref = memberships[0] ? `/org/${memberships[0].slug}/dashboard` : "/student/home";
  const backLabel = memberships[0] ? "返回机构" : "返回训练中心";

  return (
    <div className="min-h-dvh">
      <header className="border-b border-border bg-card/50">
        <div className="page-container flex h-16 items-center justify-between gap-4">
          <Brand />
          <div className="flex items-center gap-3">
            <span className="hidden max-w-48 truncate text-sm text-muted-foreground sm:inline">
              {session.profile?.display_name ?? session.user.email ?? "已登录"}
            </span>
            <Button asChild variant="outline" size="sm">
              <Link href={backHref}>{backLabel}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="page-container grid gap-6 py-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:py-12">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Building2 className="size-5 text-primary" />
              创建机构
            </CardTitle>
            <CardDescription>
              机构是训练数据与成员的隔离边界。创建后可邀请教练与学生、创建班级并分发训练任务。
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CreateOrganizationForm />
          </CardContent>
        </Card>

        <aside className="space-y-4">
          <PageHeader
            title="创建前须知"
            description="机构之间数据严格隔离，成员只能看到自己所属机构的内容。"
          />
          {TIPS.map((tip) => {
            const Icon = tip.icon;
            return (
              <Card key={tip.title}>
                <CardContent className="flex gap-3 p-4 pt-4">
                  <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                    <Icon className="size-4" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-medium">{tip.title}</p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {tip.description}
                    </p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </aside>
      </main>
    </div>
  );
}
