import type { Metadata } from "next";
import Link from "next/link";
import { SearchX, Ticket, Users } from "lucide-react";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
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
import { assignableOrgRoles, isOrgAdmin } from "@yanpb/auth-helpers";
import { PAGE_SIZE, type OrgRoleName } from "@yanpb/shared-types";
import { memberRoleSchema, pageSchema, searchQuerySchema } from "@yanpb/shared-validation";
import { getActiveOrgContext, requireUser } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import { listOrgMembers } from "@/features/members/queries";
import { MembersFilter } from "@/features/members/components/members-filter";
import { MemberRoleControl } from "@/features/members/components/member-role-control";
import { RemoveMemberDialog } from "@/features/members/components/remove-member-dialog";
import { MemberIdentity } from "@/features/members/components/member-identity";
import { OrgRoleBadge } from "@/features/orgs/components/role-badge";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "成员管理" };

type MembersPageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function singleValue(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function describeReadOnlyAction(params: {
  isSelf: boolean;
  targetRole: OrgRoleName;
  actorRole: OrgRoleName;
  canManage: boolean;
}): string {
  if (!params.canManage) return "仅管理员可操作";
  if (params.isSelf) return "不可操作本人";
  if (params.targetRole === "owner") return "机构所有者";
  if (params.targetRole === "admin" && params.actorRole !== "owner") return "仅所有者可调整管理员";
  return "—";
}

export default async function OrgMembersPage({ params, searchParams }: MembersPageProps) {
  const { orgSlug } = await params;
  const query = await searchParams;

  const ctx = await getActiveOrgContext(orgSlug);
  const session = await requireUser();

  const q = searchQuerySchema.parse(singleValue(query.q));
  const role = memberRoleSchema.optional().catch(undefined).parse(singleValue(query.role));
  const page = pageSchema.parse(singleValue(query.page));

  const result = await listOrgMembers({
    orgId: ctx.org.id,
    q,
    role,
    page,
    pageSize: PAGE_SIZE,
  });

  const basePath = `/org/${ctx.org.slug}/members`;
  const canManage = isOrgAdmin(ctx.role);
  const assignable = (assignableOrgRoles(ctx.role) as OrgRoleName[]).filter(
    (candidate) => candidate !== "owner",
  );
  const hasFilters = Boolean(q) || Boolean(role);

  function hrefFor(targetPage: number): string {
    const search = new URLSearchParams();
    if (q) search.set("q", q);
    if (role) search.set("role", role);
    if (targetPage > 1) search.set("page", String(targetPage));
    const queryString = search.toString();
    return queryString ? `${basePath}?${queryString}` : basePath;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="成员管理"
        description="查看机构成员、调整角色与移除成员。角色变更会写入审计日志。"
        breadcrumb={[{ label: "机构", href: `/org/${ctx.org.slug}/dashboard` }, { label: "成员" }]}
        actions={
          canManage ? (
            <Button asChild variant="outline">
              <Link href={`/org/${ctx.org.slug}/invites`}>
                <Ticket className="size-4" />
                邀请成员
              </Link>
            </Button>
          ) : undefined
        }
      />

      <Card>
        <CardHeader className="gap-3">
          <div className="space-y-1">
            <CardTitle>机构成员</CardTitle>
            <CardDescription>
              {result.ok
                ? `共 ${result.data.total} 名成员 · 第 ${result.data.page} / ${result.data.pageCount} 页`
                : "成员名单"}
            </CardDescription>
          </div>
          <MembersFilter basePath={basePath} q={q} role={role} />
        </CardHeader>
        <CardContent className="pt-0">
          {!result.ok ? (
            <Alert variant="error" title="成员列表加载失败">
              {result.message}
            </Alert>
          ) : result.data.rows.length === 0 ? (
            hasFilters ? (
              <EmptyState
                icon={<SearchX className="size-5" />}
                title="没有匹配的成员"
                description="尝试更换搜索关键词或角色筛选条件。"
                action={
                  <Button asChild variant="outline" size="sm">
                    <Link href={basePath}>清除筛选</Link>
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={<Users className="size-5" />}
                title="机构还没有其他成员"
                description="生成邀请码发送给教练或学生，加入后即可在这里管理角色。"
                action={
                  canManage ? (
                    <Button asChild size="sm">
                      <Link href={`/org/${ctx.org.slug}/invites`}>生成邀请码</Link>
                    </Button>
                  ) : undefined
                }
              />
            )
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>成员</TableHead>
                  <TableHead>角色</TableHead>
                  <TableHead>加入时间</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.data.rows.map(({ member, profile }) => {
                  const isSelf = member.user_id === session.user.id;
                  const manageable =
                    canManage &&
                    !isSelf &&
                    member.role !== "owner" &&
                    (ctx.role === "owner" || member.role !== "admin");

                  return (
                    <TableRow key={member.id}>
                      <TableCell>
                        <MemberIdentity
                          name={profile?.display_name ?? "成员"}
                          avatarUrl={profile?.avatar_url ?? null}
                          secondary={isSelf ? "本人" : profile?.real_name}
                        />
                      </TableCell>
                      <TableCell>
                        <OrgRoleBadge role={member.role} />
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                        {formatDateTime(member.joined_at)}
                      </TableCell>
                      <TableCell>
                        {manageable ? (
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <MemberRoleControl
                              orgSlug={ctx.org.slug}
                              orgId={ctx.org.id}
                              userId={member.user_id}
                              currentRole={member.role}
                              options={assignable}
                            />
                            <RemoveMemberDialog
                              orgSlug={ctx.org.slug}
                              orgId={ctx.org.id}
                              userId={member.user_id}
                              memberName={profile?.display_name ?? "该成员"}
                            />
                          </div>
                        ) : (
                          <p className="text-right text-xs text-muted-foreground">
                            {describeReadOnlyAction({
                              isSelf,
                              targetRole: member.role,
                              actorRole: ctx.role,
                              canManage,
                            })}
                          </p>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}

          {result.ok ? (
            <Pagination
              className="mt-4"
              page={result.data.page}
              totalPages={result.data.pageCount}
              hrefFor={hrefFor}
            />
          ) : null}
        </CardContent>
        <CardFooter className="border-t border-border pt-4">
          <p className="text-xs text-muted-foreground">
            出于隐私与安全考虑，成员邮箱仅由平台身份系统管理，不在机构成员列表公开；搜索支持昵称与真实姓名。
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}
