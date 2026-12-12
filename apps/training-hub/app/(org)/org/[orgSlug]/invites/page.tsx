import type { Metadata } from "next";
import { AlertTriangle, Ticket } from "lucide-react";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@yanpb/ui";
import {
  CLASS_ROLE_LABELS,
  ORG_ROLE_LABELS,
  type ClassRoleName,
  type OrgRoleName,
} from "@yanpb/shared-types";
import { getActiveOrgContext, requireOrgRole } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import { listOrgClasses } from "@/features/classes/queries";
import { listOrgInvites } from "@/features/invites/queries";
import {
  getInviteStatus,
  INVITE_STATUS_LABELS,
  INVITE_STATUS_VARIANTS,
} from "@/features/invites/status";
import { CreateInviteForm } from "@/features/invites/components/create-invite-form";
import { RevokeInviteDialog } from "@/features/invites/components/revoke-invite-dialog";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "邀请码" };

function roleLabel(scope: "org" | "class", role: string): string {
  if (scope === "org") return ORG_ROLE_LABELS[role as OrgRoleName] ?? role;
  return CLASS_ROLE_LABELS[role as ClassRoleName] ?? role;
}

/** Invite creation (plaintext shown once) + invite list/revoke. Managers only. */
export default async function OrgInvitesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await getActiveOrgContext(orgSlug);
  requireOrgRole(ctx, ["owner", "admin", "coach"]);

  const [classesResult, invitesResult] = await Promise.all([
    listOrgClasses(ctx.org.id),
    listOrgInvites(ctx.org.id),
  ]);

  const classOptions = classesResult.ok
    ? classesResult.data.map(({ classRow }) => ({
        id: classRow.id,
        name: classRow.name,
        code: classRow.code,
      }))
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="邀请码"
        description="通过邀请码让教练、助教与学生加入机构或班级。邀请码只展示一次，数据库仅保存哈希。"
        breadcrumb={[{ label: "机构", href: `/org/${ctx.org.slug}/dashboard` }, { label: "邀请" }]}
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Ticket className="size-4.5 text-primary" />
              生成邀请码
            </CardTitle>
            <CardDescription>
              选择邀请范围与角色，设置使用次数与有效期后生成。生成后请立即复制发送。
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!classesResult.ok ? (
              <Alert variant="warning" title="班级列表加载失败" className="mb-4">
                {classesResult.message}。你仍可生成机构范围的邀请码。
              </Alert>
            ) : null}
            <CreateInviteForm
              orgSlug={ctx.org.slug}
              orgId={ctx.org.id}
              actorRole={ctx.role}
              classes={classOptions}
            />
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">如何分享邀请码</CardTitle>
            <CardDescription>邀请码等同于加入凭据，请通过可信渠道私下发送。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>1. 被邀请人打开注册页，在「邀请码」输入框中粘贴邀请码完成注册。</p>
            <p>2. 已注册的用户也可以在机构兑换页面输入邀请码加入。</p>
            <p>3. 邀请码受有效期与使用次数限制，过期或超次数后自动失效。</p>
            <p>4. 如发现泄露，请立即在右侧列表撤销该邀请码。</p>
            <div className="flex gap-2 rounded-md border border-warning/30 bg-warning/10 p-3 text-xs text-foreground">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
              <p>
                安全提示：明文邀请码不会存入数据库；本页面刷新后无法再次查看，只能重新生成或撤销。
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>邀请记录</CardTitle>
          <CardDescription>
            {invitesResult.ok ? `最近 ${invitesResult.data.length} 条邀请码记录` : "邀请码记录"}
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-0">
          {!invitesResult.ok ? (
            <Alert variant="error" title="邀请记录加载失败">
              {invitesResult.message}
            </Alert>
          ) : invitesResult.data.length === 0 ? (
            <EmptyState
              icon={<Ticket className="size-5" />}
              title="还没有生成邀请码"
              description="在上方选择范围与角色生成第一张邀请码，复制后发送给要邀请的成员。"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>邀请码</TableHead>
                  <TableHead>范围</TableHead>
                  <TableHead>角色</TableHead>
                  <TableHead>过期时间</TableHead>
                  <TableHead className="text-right">使用</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>创建时间</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invitesResult.data.map(({ invite, classLabel }) => {
                  const status = getInviteStatus(invite);
                  return (
                    <TableRow key={invite.id}>
                      <TableCell>
                        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                          {invite.code_hint}
                          ••••
                        </code>
                      </TableCell>
                      <TableCell className="text-xs">
                        {invite.scope === "org" ? "加入机构" : (classLabel ?? "班级")}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{roleLabel(invite.scope, invite.role)}</Badge>
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                        {formatDateTime(invite.expires_at)}
                      </TableCell>
                      <TableCell className="text-right text-sm tabular-nums">
                        {invite.used_count}/{invite.max_uses}
                      </TableCell>
                      <TableCell>
                        <Badge variant={INVITE_STATUS_VARIANTS[status]}>
                          {INVITE_STATUS_LABELS[status]}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                        {formatDateTime(invite.created_at)}
                      </TableCell>
                      <TableCell className="text-right">
                        {status === "active" ? (
                          <RevokeInviteDialog
                            orgSlug={ctx.org.slug}
                            inviteId={invite.id}
                            codeHint={invite.code_hint}
                          />
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
