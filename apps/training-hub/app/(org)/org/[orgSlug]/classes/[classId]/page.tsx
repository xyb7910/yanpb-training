import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { GraduationCap, Users } from "lucide-react";
import {
  Alert,
  Badge,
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
import { canManageClass } from "@yanpb/auth-helpers";
import { getActiveOrgContext, getMyClassRoles, requireUser } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import { getClassForOrg, listClassMembers } from "@/features/classes/queries";
import { listMemberDirectory } from "@/features/members/queries";
import { ArchiveClassDialog } from "@/features/classes/components/archive-class-dialog";
import { AddClassMemberForm } from "@/features/classes/components/add-class-member-form";
import { RemoveClassMemberDialog } from "@/features/classes/components/remove-class-member-dialog";
import { ClassRoleBadge } from "@/features/orgs/components/role-badge";
import { MemberIdentity } from "@/features/members/components/member-identity";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "班级详情" };

const uuidSchema = z.string().uuid();

/** Class detail: roster, membership management and archive state. */
export default async function ClassDetailPage({
  params,
}: {
  params: Promise<{ orgSlug: string; classId: string }>;
}) {
  const { orgSlug, classId } = await params;
  if (!uuidSchema.safeParse(classId).success) notFound();

  const ctx = await getActiveOrgContext(orgSlug);
  const session = await requireUser();
  const basePath = `/org/${ctx.org.slug}/classes`;

  const classResult = await getClassForOrg(ctx.org.id, classId);

  if (!classResult.ok) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="班级详情"
          breadcrumb={[
            { label: "机构", href: `/org/${ctx.org.slug}/dashboard` },
            { label: "班级", href: basePath },
            { label: "详情" },
          ]}
        />
        <Alert variant="error" title="班级加载失败">
          {classResult.message}
        </Alert>
      </div>
    );
  }

  const classRow = classResult.data;
  if (!classRow) notFound();

  const classRoles = await getMyClassRoles(ctx.org.id);
  const myClassRole = classRoles.get(classRow.id) ?? null;
  const canManage = canManageClass(ctx.role, myClassRole);

  const membersResult = await listClassMembers(classRow.id);
  const members = membersResult.ok ? membersResult.data : [];
  const staffCount = members.filter((item) => item.member.role !== "student").length;
  const studentCount = members.filter((item) => item.member.role === "student").length;

  const directory = canManage ? await listMemberDirectory(ctx.org.id) : [];
  const existingUserIds = new Set(members.map((item) => item.member.user_id));
  const candidates = directory.filter((item) => !existingUserIds.has(item.userId));

  return (
    <div className="space-y-6">
      <PageHeader
        title={classRow.name}
        description={classRow.description ?? "班级成员与角色管理。"}
        breadcrumb={[
          { label: "机构", href: `/org/${ctx.org.slug}/dashboard` },
          { label: "班级", href: basePath },
          { label: classRow.name },
        ]}
        actions={
          canManage ? (
            <ArchiveClassDialog
              orgSlug={ctx.org.slug}
              classId={classRow.id}
              status={classRow.status}
              className={classRow.name}
            />
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">
          <GraduationCap className="size-3" />
          短码 {classRow.code}
        </Badge>
        {classRow.term ? <Badge variant="outline">期次 {classRow.term}</Badge> : null}
        {classRow.status === "active" ? (
          <Badge variant="success">进行中</Badge>
        ) : (
          <Badge variant="outline">已归档</Badge>
        )}
        {myClassRole ? (
          <span className="text-xs text-muted-foreground">
            我在本班的角色：
            <ClassRoleBadge role={myClassRole} />
          </span>
        ) : null}
      </div>

      {classRow.status === "archived" ? (
        <Alert variant="warning" title="班级已归档">
          已归档班级为只读状态：无法添加成员或分发新任务。若需要继续使用，请恢复班级。
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="学生"
          value={studentCount}
          hint="班级内学生成员"
          icon={<Users className="size-4" />}
        />
        <StatCard
          label="教练与助教"
          value={staffCount}
          hint="主讲教练 / 助教"
          icon={<GraduationCap className="size-4" />}
        />
        <StatCard
          label="创建时间"
          value={formatDateTime(classRow.created_at)}
          hint="班级创建于 Asia/Shanghai"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>班级成员</CardTitle>
          <CardDescription>
            {membersResult.ok ? `共 ${members.length} 名成员` : "成员名单"}
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-0">
          {!membersResult.ok ? (
            <Alert variant="error" title="班级成员加载失败">
              {membersResult.message}
            </Alert>
          ) : members.length === 0 ? (
            <EmptyState
              icon={<Users className="size-5" />}
              title="班级还没有成员"
              description={
                canManage
                  ? "在下方添加机构成员到本班，或通过班级邀请码邀请学生加入。"
                  : "请联系教练或机构管理员将你加入班级。"
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>成员</TableHead>
                  <TableHead>班级角色</TableHead>
                  <TableHead>加入时间</TableHead>
                  {canManage ? <TableHead className="text-right">操作</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map(({ member, profile }) => {
                  const isSelf = member.user_id === session.user.id;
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
                        <ClassRoleBadge role={member.role} />
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                        {formatDateTime(member.joined_at)}
                      </TableCell>
                      {canManage ? (
                        <TableCell className="text-right">
                          <RemoveClassMemberDialog
                            orgSlug={ctx.org.slug}
                            classId={classRow.id}
                            userId={member.user_id}
                            memberName={profile?.display_name ?? "该成员"}
                          />
                        </TableCell>
                      ) : null}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>添加班级成员</CardTitle>
            <CardDescription>
              只能添加本机构的有效成员。若成员尚未加入机构，请先在「邀请」页生成机构邀请码。
            </CardDescription>
          </CardHeader>
          <CardContent>
            {classRow.status === "archived" ? (
              <Alert variant="info" title="班级已归档">
                恢复班级后才能添加成员。
              </Alert>
            ) : (
              <AddClassMemberForm
                orgSlug={ctx.org.slug}
                classId={classRow.id}
                candidates={candidates}
              />
            )}
          </CardContent>
        </Card>
      ) : (
        <p className="text-xs text-muted-foreground">
          仅班级教练或机构管理员可以管理班级成员。如需调整请
          <Link href={`/org/${ctx.org.slug}/members`} className="mx-1 text-primary hover:underline">
            联系管理员
          </Link>
          。
        </p>
      )}
    </div>
  );
}
