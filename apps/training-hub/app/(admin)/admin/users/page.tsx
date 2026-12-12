import Link from "next/link";
import { isPlatformAdmin } from "@yanpb/auth-helpers";
import { PAGE_SIZE } from "@yanpb/shared-types";
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Input,
  PageHeader,
  Pagination,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@yanpb/ui";
import { requirePlatformStaff } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import { SupportRoleToggle } from "@/features/admin/components/support-role-toggle";
import { formatPlatformRoles, shortId } from "@/features/admin/display";
import { buildHref, readPage, readSearch, type SearchParamsRecord } from "@/features/admin/params";
import { listAdminUsers } from "@/features/admin/queries";

export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<SearchParamsRecord> };

export default async function AdminUsersPage({ searchParams }: PageProps) {
  const { user, roles } = await requirePlatformStaff();
  const params = await searchParams;

  const q = readSearch(params, "q");
  const page = readPage(params);
  const canWrite = isPlatformAdmin(roles);

  const list = await listAdminUsers({ q, page });
  const totalPages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <PageHeader
        title="用户与平台角色"
        description="平台账号检索与平台角色管理。机构角色请在机构详情页查看。"
        breadcrumb={[{ label: "平台管理" }, { label: "用户" }]}
      />

      <Alert variant="info" title="关于邮箱与隐私边界">
        邮箱只存储在 Supabase Auth（<code className="font-mono text-xs">auth.users</code>）中，平台端不读取邮箱；本页仅展示
        profile 档案信息（展示名、注册时间、所属机构数、平台角色），读取范围由
        <code className="mx-1 font-mono text-xs">profiles_select_platform_staff</code>
        策略限定为平台人员。按邮箱检索需要数据库提供受控视图/RPC（已作为待补项上报）。
      </Alert>

      {!canWrite ? (
        <Alert variant="info" title="当前为只读模式">
          support 角色可以查看用户列表，但平台角色授予/撤销按钮已隐藏，且服务端会拒绝写入。
        </Alert>
      ) : null}

      {list.error ? (
        <Alert variant="error" title="用户列表加载失败">
          {list.error}
        </Alert>
      ) : null}

      <form method="get" className="flex flex-wrap items-center gap-2">
        <Input
          name="q"
          defaultValue={q}
          placeholder="按展示名搜索"
          className="w-full max-w-xs"
          aria-label="搜索用户展示名"
        />
        <Button type="submit" variant="outline">
          搜索
        </Button>
        {q ? (
          <Button type="button" variant="ghost" asChild>
            <Link href="/admin/users">清除搜索</Link>
          </Button>
        ) : null}
      </form>

      {list.rows.length === 0 && !list.error ? (
        <EmptyState
          title="没有找到用户"
          description={q ? "没有匹配当前关键词的用户，尝试更换关键词或清空搜索。" : "平台还没有任何已注册用户。"}
          action={
            q ? (
              <Button variant="outline" asChild>
                <Link href="/admin/users">清空搜索</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>用户</TableHead>
              <TableHead>注册时间</TableHead>
              <TableHead>所属机构</TableHead>
              <TableHead>平台角色</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.rows.map((row) => {
              const isSelf = row.profile.id === user.id;
              const hasSupport = row.platformRoles.includes("support");
              return (
                <TableRow key={row.profile.id}>
                  <TableCell>
                    <p className="font-medium">{row.profile.display_name}</p>
                    <p className="font-mono text-xs text-muted-foreground">{shortId(row.profile.id)}</p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {formatDateTime(row.profile.created_at)}
                  </TableCell>
                  <TableCell>
                    {row.organizationCount === 0 ? (
                      <span className="text-muted-foreground">未加入机构</span>
                    ) : (
                      <span>
                        {row.organizationCount} 个机构
                        <span className="ml-1 text-xs text-muted-foreground">
                          （{row.organizationRoles.join(" / ")}）
                        </span>
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {row.platformRoles.length === 0 ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {row.platformRoles.map((role) => (
                          <Badge key={role} variant={role === "platform_admin" ? "default" : "secondary"}>
                            {formatPlatformRoles([role])}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-2">
                      {!canWrite || isSelf ? (
                        <span className="text-xs text-muted-foreground" title={isSelf ? "不能修改自己的平台角色" : undefined}>
                          {isSelf ? "当前账号" : "只读"}
                        </span>
                      ) : (
                        <SupportRoleToggle
                          userId={row.profile.id}
                          displayName={row.profile.display_name}
                          hasSupport={hasSupport}
                        />
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          共 {list.total.toLocaleString("zh-CN")} 个用户，第 {page} / {totalPages} 页。
        </p>
        <Pagination
          page={page}
          totalPages={totalPages}
          hrefFor={(nextPage) => buildHref("/admin/users", { q, page: nextPage })}
        />
      </div>
    </div>
  );
}
