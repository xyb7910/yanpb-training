import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, GraduationCap, Info } from "lucide-react";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@yanpb/ui";
import { isOrgManager } from "@yanpb/auth-helpers";
import { getActiveOrgContext } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { listOrgClasses } from "@/features/classes/queries";
import { CreateClassDialog } from "@/features/classes/components/create-class-dialog";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "班级管理" };

/** Class list. Managers see every class, students only their own (RLS). */
export default async function OrgClassesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await getActiveOrgContext(orgSlug);
  const result = await listOrgClasses(ctx.org.id);
  const canManage = isOrgManager(ctx.role);
  const basePath = `/org/${ctx.org.slug}/classes`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="班级管理"
        description="班级是分发训练任务的最小单位。一个班级可以有多位教练共同管理。"
        breadcrumb={[{ label: "机构", href: `/org/${ctx.org.slug}/dashboard` }, { label: "班级" }]}
        actions={
          canManage ? <CreateClassDialog orgSlug={ctx.org.slug} orgId={ctx.org.id} /> : undefined
        }
      />

      {!canManage ? (
        <Alert variant="info" title="只读视图">
          学生仅能查看自己所在的班级。如需创建班级或调整成员，请联系教练或机构管理员。
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>班级列表</CardTitle>
          <CardDescription>
            {result.ok ? `当前可见 ${result.data.length} 个班级` : "班级数据"}
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-0">
          {!result.ok ? (
            <Alert variant="error" title="班级列表加载失败">
              {result.message}
            </Alert>
          ) : result.data.length === 0 ? (
            <EmptyState
              icon={<GraduationCap className="size-5" />}
              title={canManage ? "还没有创建班级" : "你还没有加入任何班级"}
              description={
                canManage
                  ? "创建第一个班级后，即可把机构成员加入班级并分发训练任务。"
                  : "请联系教练或机构管理员，通过邀请码或班级名单将你加入班级。"
              }
              action={
                canManage ? (
                  <CreateClassDialog orgSlug={ctx.org.slug} orgId={ctx.org.id} />
                ) : undefined
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>班级</TableHead>
                  <TableHead>短码</TableHead>
                  <TableHead>期次</TableHead>
                  <TableHead className="text-right">学生数</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>创建时间</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.data.map(({ classRow, studentCount }) => (
                  <TableRow key={classRow.id}>
                    <TableCell>
                      <div className="min-w-0">
                        <Link
                          href={`${basePath}/${classRow.id}`}
                          className="truncate text-sm font-medium hover:text-primary"
                        >
                          {classRow.name}
                        </Link>
                        {classRow.description ? (
                          <p className="max-w-80 truncate text-xs text-muted-foreground">
                            {classRow.description}
                          </p>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                        {classRow.code}
                      </code>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {classRow.term ?? "—"}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums">
                      {studentCount}
                    </TableCell>
                    <TableCell>
                      {classRow.status === "active" ? (
                        <Badge variant="success">进行中</Badge>
                      ) : (
                        <Badge variant="outline">已归档</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                      {formatDate(classRow.created_at)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild variant="ghost" size="sm">
                        <Link href={`${basePath}/${classRow.id}`}>
                          详情
                          <ArrowRight className="size-4" />
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {canManage && result.ok && result.data.length > 0 ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Info className="size-3.5" />
          班级归档后变为只读：不再接收新任务与成员，但历史数据与名单保留，可随时恢复。
        </p>
      ) : null}
    </div>
  );
}
