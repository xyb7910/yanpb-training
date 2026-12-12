import { switchWorkspace } from "@/lib/auth/actions";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  ClipboardList,
  GraduationCap,
  Settings,
  Ticket,
  UserCog,
  Users,
} from "lucide-react";
import {
  Alert,
  BarChart,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  PageHeader,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@yanpb/ui";
import { isOrgAdmin, isOrgManager } from "@yanpb/auth-helpers";
import { ORG_ROLE_LABELS } from "@yanpb/shared-types";
import { getActiveOrgContext } from "@/lib/auth/session";
import { formatDate, formatDateTime } from "@/lib/format";
import { getOrgOverview } from "@/features/orgs/queries";
import { OrgRoleBadge } from "@/features/orgs/components/role-badge";
import { MemberIdentity } from "@/features/members/components/member-identity";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "机构概览" };

/** Tenant dashboard: real counts, role distribution and recent joins. */
export default async function OrgDashboardPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await getActiveOrgContext(orgSlug);
  const basePath = `/org/${ctx.org.slug}`;
  const overview = await getOrgOverview(ctx.org.id);

  const canManage = isOrgManager(ctx.role);
  const isAdmin = isOrgAdmin(ctx.role);

  const quickLinks = [
    {
      href: `${basePath}/members`,
      label: "成员管理",
      description: "查看成员名单、调整角色",
      icon: Users,
      visible: true,
    },
    {
      href: `${basePath}/classes`,
      label: "班级管理",
      description: "创建班级、维护班级成员",
      icon: GraduationCap,
      visible: true,
    },
    {
      href: `${basePath}/invites`,
      label: "邀请码",
      description: "生成邀请码并复制分享",
      icon: Ticket,
      visible: canManage,
    },
    {
      href: `${basePath}/settings`,
      label: "机构设置",
      description: "机构资料与危险操作",
      icon: Settings,
      visible: isAdmin,
    },
  ].filter((item) => item.visible);

  return (
    <div className="space-y-6">
      <PageHeader
        title={ctx.org.name}
        description={ctx.org.description ?? "机构概览：成员规模、班级与最近加入情况。"}
        breadcrumb={[{ label: "机构", href: `${basePath}/dashboard` }, { label: "概览" }]}
        actions={
          <>
            {(canManage || ctx.role === "assistant") && (
              <form action={switchWorkspace.bind(null, ctx.org.id, "/coach/dashboard")}>
                <Button type="submit" variant="outline">
                  {canManage ? "进入教练工作台" : "前往提交审核"}
                  <ArrowRight />
                </Button>
              </form>
            )}
            {canManage ? (
              <Button asChild variant="outline">
                <Link href={`${basePath}/invites`}>
                  <Ticket className="size-4" />
                  邀请成员
                </Link>
              </Button>
            ) : null}
            <Button asChild>
              <Link href={`${basePath}/classes`}>
                <GraduationCap className="size-4" />
                查看班级
              </Link>
            </Button>
          </>
        }
      />

      {!overview.ok ? (
        <Alert variant="error" title="机构数据加载失败">
          {overview.message}。请刷新页面重试，若持续失败请联系平台管理员。
        </Alert>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="机构成员"
              value={overview.data.memberCount}
              hint="状态为有效的机构成员"
              icon={<Users className="size-4" />}
            />
            <StatCard
              label="班级总数"
              value={overview.data.classCount}
              hint="含已归档班级"
              icon={<GraduationCap className="size-4" />}
            />
            <StatCard
              label="已发布任务"
              value={overview.data.publishedAssignmentCount ?? "—"}
              hint={
                overview.data.publishedAssignmentCount === null
                  ? "任务模块尚未启用"
                  : "当前处于已发布状态的任务"
              }
              icon={<ClipboardList className="size-4" />}
            />
            <StatCard
              label="我的角色"
              value={ORG_ROLE_LABELS[ctx.role]}
              hint={`加入于 ${formatDate(ctx.membership.joined_at)}`}
              icon={<UserCog className="size-4" />}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle>最近加入的成员</CardTitle>
                  <CardDescription>按加入时间倒序，最多展示 8 条。</CardDescription>
                </div>
                <Button asChild variant="ghost" size="sm">
                  <Link href={`${basePath}/members`}>
                    查看全部
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent>
                {overview.data.recentMembers.length === 0 ? (
                  <EmptyState
                    title="还没有其他成员"
                    description="生成一张邀请码发送给教练或学生，他们加入后会出现在这里。"
                    action={
                      canManage ? (
                        <Button asChild size="sm">
                          <Link href={`${basePath}/invites`}>生成邀请码</Link>
                        </Button>
                      ) : undefined
                    }
                  />
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>成员</TableHead>
                        <TableHead>角色</TableHead>
                        <TableHead className="text-right">加入时间</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {overview.data.recentMembers.map(({ member, profile }) => (
                        <TableRow key={member.id}>
                          <TableCell>
                            <MemberIdentity
                              name={profile?.display_name ?? "成员"}
                              avatarUrl={profile?.avatar_url ?? null}
                              secondary={profile?.real_name}
                            />
                          </TableCell>
                          <TableCell>
                            <OrgRoleBadge role={member.role} />
                          </TableCell>
                          <TableCell className="text-right text-xs text-muted-foreground">
                            {formatDateTime(member.joined_at)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">角色分布</CardTitle>
                  <CardDescription>共 {overview.data.memberCount} 名有效成员</CardDescription>
                </CardHeader>
                <CardContent>
                  <BarChart
                    data={overview.data.roleCounts
                      .filter((item) => item.count > 0)
                      .map((item) => ({ label: ORG_ROLE_LABELS[item.role], value: item.count }))}
                    emptyLabel="暂无成员数据"
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">快捷入口</CardTitle>
                  <CardDescription>常用机构管理操作</CardDescription>
                </CardHeader>
                <CardContent className="space-y-1">
                  {quickLinks.map((link) => {
                    const Icon = link.icon;
                    return (
                      <Link
                        key={link.href}
                        href={link.href}
                        className="group flex items-center gap-3 rounded-md px-2 py-2 transition-colors hover:bg-muted"
                      >
                        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
                          <Icon className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium">{link.label}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {link.description}
                          </span>
                        </span>
                        <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                      </Link>
                    );
                  })}
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
