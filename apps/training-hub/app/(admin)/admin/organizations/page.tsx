import Link from "next/link";
import { isPlatformAdmin } from "@yanpb/auth-helpers";
import { PAGE_SIZE } from "@yanpb/shared-types";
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
import { formatDate, formatDateTime } from "@/lib/format";
import { OrgStatusDialog } from "@/features/admin/components/org-status-dialog";
import { StatusFilter } from "@/features/admin/components/status-filter";
import {
  ORGANIZATION_STATUS_LABELS,
  ORGANIZATION_STATUS_VARIANTS,
  truncate,
} from "@/features/admin/display";
import {
  buildHref,
  readOrganizationStatusFilter,
  readPage,
  readSearch,
  readUuidParam,
  type SearchParamsRecord,
} from "@/features/admin/params";
import { getAdminOrganizationDetail, listAdminOrganizations } from "@/features/admin/queries";

export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<SearchParamsRecord> };

const STATUS_OPTIONS = [
  { value: "all", label: "全部状态" },
  { value: "active", label: "正常" },
  { value: "suspended", label: "已停用" },
];

export default async function AdminOrganizationsPage({ searchParams }: PageProps) {
  const { roles } = await requirePlatformStaff();
  const params = await searchParams;

  const q = readSearch(params, "q");
  const status = readOrganizationStatusFilter(params);
  const page = readPage(params);
  const detailId = readUuidParam(params, "detail");
  const canWrite = isPlatformAdmin(roles);

  const list = await listAdminOrganizations({ q, status, page });
  const detail = detailId ? await getAdminOrganizationDetail(detailId) : null;
  const totalPages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));

  const listHref = (overrides: Record<string, string | number | undefined | null>) =>
    buildHref("/admin/organizations", { q, status, page, ...overrides });
  const detailCloseHref = buildHref("/admin/organizations", { q, status, page });

  return (
    <div className="space-y-6">
      <PageHeader
        title="机构管理"
        description="平台全部机构：搜索、查看规模、停用或启用。机构数据跨租户可见，但仅展示运营所需字段。"
        breadcrumb={[{ label: "平台管理" }, { label: "机构" }]}
      />

      {!canWrite ? (
        <Alert variant="info" title="当前为只读模式">
          support 角色可以查看机构列表，但停用 / 启用按钮已隐藏，且服务端会拒绝写入。
        </Alert>
      ) : null}

      {list.error ? (
        <Alert variant="error" title="机构列表加载失败">
          {list.error}
        </Alert>
      ) : null}

      <div className="space-y-3">
        <form method="get" className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="status" value={status} />
          <Input
            name="q"
            defaultValue={q}
            placeholder="搜索机构名称或 slug"
            className="w-full max-w-xs"
            aria-label="搜索机构"
          />
          <Button type="submit" variant="outline">
            搜索
          </Button>
          {q ? (
            <Button type="button" variant="ghost" asChild>
              <Link href={buildHref("/admin/organizations", { status })}>清除搜索</Link>
            </Button>
          ) : null}
        </form>
        <StatusFilter options={STATUS_OPTIONS} current={status} hrefFor={(value) => listHref({ status: value, page: 1 })} />
      </div>

      {detail ? (
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>机构详情</CardTitle>
              <CardDescription>
                {detail.org ? `${detail.org.name} · /${detail.org.slug}` : "该机构不存在或已不可见。"}
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href={detailCloseHref}>收起</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {detail.error ? <Alert variant="error">{detail.error}</Alert> : null}
            {detail.org ? (
              <>
                <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <dt className="text-xs text-muted-foreground">所有者</dt>
                    <dd className="mt-1 font-medium">{detail.ownerName ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">状态</dt>
                    <dd className="mt-1">
                      <Badge variant={ORGANIZATION_STATUS_VARIANTS[detail.org.status]}>
                        {ORGANIZATION_STATUS_LABELS[detail.org.status]}
                      </Badge>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">创建时间</dt>
                    <dd className="mt-1">{formatDateTime(detail.org.created_at)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">最近更新</dt>
                    <dd className="mt-1">{formatDateTime(detail.org.updated_at)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">班级数（活跃）</dt>
                    <dd className="mt-1 tabular-nums">
                      {detail.classTotal ?? "—"}（{detail.classActive ?? "—"}）
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">成员数（活跃）</dt>
                    <dd className="mt-1 tabular-nums">
                      {detail.memberTotal ?? "—"}（{detail.memberActive ?? "—"}）
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-muted-foreground">机构简介</dt>
                    <dd className="mt-1 text-muted-foreground">
                      {detail.org.description ? truncate(detail.org.description, 200) : "—"}
                    </dd>
                  </div>
                </dl>
                <div>
                  <Button variant="outline" size="sm" asChild>
                    <Link href={buildHref("/admin/audit-logs", { org: detail.org.id })}>查看该机构审计日志</Link>
                  </Button>
                </div>
              </>
            ) : (
              <EmptyState title="机构不存在" description="可能已被删除，或链接中的 id 不正确。" />
            )}
          </CardContent>
        </Card>
      ) : null}

      {list.rows.length === 0 && !list.error ? (
        <EmptyState
          title="没有找到机构"
          description={q ? "没有匹配当前搜索条件的机构，尝试更换关键词或清空搜索。" : "平台还没有任何机构注册。"}
          action={
            q ? (
              <Button variant="outline" asChild>
                <Link href={buildHref("/admin/organizations", { status })}>清空搜索</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>机构</TableHead>
              <TableHead>所有者</TableHead>
              <TableHead>成员数</TableHead>
              <TableHead>创建时间</TableHead>
              <TableHead>状态</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.rows.map((row) => (
              <TableRow key={row.org.id}>
                <TableCell>
                  <p className="font-medium">{row.org.name}</p>
                  <p className="font-mono text-xs text-muted-foreground">/{row.org.slug}</p>
                </TableCell>
                <TableCell className="whitespace-nowrap">{row.ownerName ?? "—"}</TableCell>
                <TableCell className="tabular-nums">{row.memberCount ?? "—"}</TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">
                  {formatDate(row.org.created_at)}
                </TableCell>
                <TableCell>
                  <Badge variant={ORGANIZATION_STATUS_VARIANTS[row.org.status]}>
                    {ORGANIZATION_STATUS_LABELS[row.org.status]}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div className="flex items-center justify-end gap-2">
                    <Button variant="ghost" size="sm" asChild>
                      <Link href={listHref({ detail: row.org.id })}>详情</Link>
                    </Button>
                    {canWrite ? (
                      <OrgStatusDialog orgId={row.org.id} orgName={row.org.name} currentStatus={row.org.status} />
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          共 {list.total.toLocaleString("zh-CN")} 个机构，第 {page} / {totalPages} 页。
        </p>
        <Pagination page={page} totalPages={totalPages} hrefFor={(nextPage) => listHref({ page: nextPage })} />
      </div>
    </div>
  );
}
