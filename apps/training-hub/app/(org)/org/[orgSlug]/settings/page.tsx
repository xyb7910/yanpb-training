import type { Metadata } from "next";
import { Building2, ShieldAlert } from "lucide-react";
import {
  Alert,
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  Separator,
} from "@yanpb/ui";
import type { OrgRoleName } from "@yanpb/shared-types";
import { getActiveOrgContext, requireOrgRole, requireUser } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import { listMemberDirectory } from "@/features/members/queries";
import { OrganizationSettingsForm } from "@/features/orgs/components/organization-settings-form";
import { TransferOwnershipDialog } from "@/features/orgs/components/transfer-ownership-dialog";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "机构设置" };

/** Organization profile editing + owner-only danger zone. */
export default async function OrgSettingsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await getActiveOrgContext(orgSlug);
  requireOrgRole(ctx, ["owner", "admin"]);

  const session = await requireUser();
  const isOwner = ctx.role === "owner";

  const candidates = isOwner
    ? (await listMemberDirectory(ctx.org.id))
        .filter((member) => member.userId !== session.user.id)
        .map((member) => ({
          userId: member.userId,
          displayName: member.displayName,
          role: member.role as OrgRoleName,
        }))
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="机构设置"
        description="编辑机构资料，查看只读标识信息，并处理所有权等敏感操作。"
        breadcrumb={[{ label: "机构", href: `/org/${ctx.org.slug}/dashboard` }, { label: "设置" }]}
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="size-4.5 text-primary" />
              机构资料
            </CardTitle>
            <CardDescription>
              名称与描述对机构成员可见；Logo 链接需为可公开访问的图片地址。
            </CardDescription>
          </CardHeader>
          <CardContent>
            <OrganizationSettingsForm
              orgSlug={ctx.org.slug}
              defaultName={ctx.org.name}
              defaultDescription={ctx.org.description}
              defaultLogoUrl={ctx.org.logo_url}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">只读信息</CardTitle>
            <CardDescription>以下字段由系统维护，不可在此修改。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">机构标识</span>
              <code className="rounded bg-muted px-2 py-0.5 font-mono text-xs">
                /org/{ctx.org.slug}
              </code>
            </div>
            <Separator />
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">机构 ID</span>
              <code className="max-w-44 truncate rounded bg-muted px-2 py-0.5 font-mono text-xs">
                {ctx.org.id}
              </code>
            </div>
            <Separator />
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">创建时间</span>
              <span className="text-xs">{formatDateTime(ctx.org.created_at)}</span>
            </div>
            <Separator />
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">机构状态</span>
              {ctx.org.status === "active" ? (
                <Badge variant="success">正常运行</Badge>
              ) : (
                <Badge variant="warning">已停用</Badge>
              )}
            </div>
            <Separator />
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">我的角色</span>
              <span className="text-xs">{isOwner ? "机构所有者" : "机构管理员"}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {isOwner ? (
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <ShieldAlert className="size-4.5" />
              危险区
            </CardTitle>
            <CardDescription>
              以下操作影响机构控制权，请谨慎执行。所有操作都会写入审计日志。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col gap-3 rounded-md border border-border p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <p className="text-sm font-medium">转移机构所有权</p>
                <p className="text-xs text-muted-foreground">
                  将所有者角色转移给机构内其他成员，转移后你将成为机构管理员，不可自助撤销。
                </p>
              </div>
              <TransferOwnershipDialog orgSlug={ctx.org.slug} candidates={candidates} />
            </div>
            <Alert variant="info" title="需要停用机构？">
              机构停用由平台管理员统一处理。如需停用或注销机构，请联系平台管理员并提供机构标识
              <code className="mx-1 rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                {ctx.org.slug}
              </code>
              。
            </Alert>
          </CardContent>
        </Card>
      ) : (
        <Alert variant="info" title="危险区仅机构所有者可见">
          转移所有权、停用机构等敏感操作仅机构所有者或平台管理员可执行。
        </Alert>
      )}
    </div>
  );
}
