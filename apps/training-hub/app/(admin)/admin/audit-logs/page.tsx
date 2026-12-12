import Link from "next/link";
import { Download } from "lucide-react";
import {
  Alert,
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
import { formatDateTime, formatRelative } from "@/lib/format";
import { formatAuditSummary, shortId } from "@/features/admin/display";
import {
  buildHref,
  readDateParam,
  readPage,
  readSearch,
  readUuidParam,
  type SearchParamsRecord,
} from "@/features/admin/params";
import { AUDIT_PAGE_SIZE, listAdminAuditLogs, listOrganizationFilterOptions } from "@/features/admin/queries";

export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<SearchParamsRecord> };

const selectClassName =
  "h-9 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

export default async function AdminAuditLogsPage({ searchParams }: PageProps) {
  await requirePlatformStaff();
  const params = await searchParams;

  const filters = {
    action: readSearch(params, "action", 80),
    orgId: readUuidParam(params, "org"),
    from: readDateParam(params, "from"),
    to: readDateParam(params, "to"),
  };
  const page = readPage(params);

  const [list, orgOptions] = await Promise.all([
    listAdminAuditLogs({ filters, page }),
    listOrganizationFilterOptions(),
  ]);

  const totalPages = Math.max(1, Math.ceil(list.total / AUDIT_PAGE_SIZE));
  const exportHref = buildHref("/admin/audit-logs/export", {
    action: filters.action,
    org: filters.orgId,
    from: filters.from,
    to: filters.to,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="审计日志"
        description="平台敏感操作记录（只追加，不可修改或删除）。按时间倒序展示，每页 50 条。"
        breadcrumb={[{ label: "平台管理" }, { label: "审计日志" }]}
        actions={
          <Button variant="outline" asChild>
            <Link href={exportHref} prefetch={false}>
              <Download className="size-4" />
              导出 CSV（最多 5000 行）
            </Link>
          </Button>
        }
      />

      <Alert variant="info" title="只读">
        审计日志由数据库以只追加方式写入，平台端没有任何修改 / 删除入口；CSV 导出同样需要平台角色校验。
      </Alert>

      {list.error ? (
        <Alert variant="error" title="审计日志加载失败">
          {list.error}
        </Alert>
      ) : null}
      {orgOptions.error ? (
        <Alert variant="warning" title="机构筛选项加载失败">
          {orgOptions.error}（仍可按动作与时间筛选）
        </Alert>
      ) : null}

      <form method="get" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <label className="space-y-1 text-xs text-muted-foreground">
          <span>动作关键词</span>
          <Input name="action" defaultValue={filters.action} placeholder="如 org.status / platform.role" />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          <span>机构</span>
          <select name="org" defaultValue={filters.orgId ?? ""} className={`${selectClassName} w-full`}>
            <option value="">全部机构</option>
            {orgOptions.options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          <span>开始日期</span>
          <Input type="date" name="from" defaultValue={filters.from ?? ""} />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          <span>结束日期</span>
          <Input type="date" name="to" defaultValue={filters.to ?? ""} />
        </label>
        <div className="flex items-end gap-2">
          <Button type="submit" variant="outline">
            筛选
          </Button>
          <Button type="button" variant="ghost" asChild>
            <Link href="/admin/audit-logs">重置</Link>
          </Button>
        </div>
      </form>

      {list.rows.length === 0 && !list.error ? (
        <EmptyState
          title="没有匹配的审计记录"
          description="尝试放宽筛选条件（清空关键词或扩大日期范围）。机构停用、市场审核、平台角色变更等操作都会写入审计日志。"
          action={
            <Button variant="outline" asChild>
              <Link href="/admin/audit-logs">重置筛选</Link>
            </Button>
          }
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>时间</TableHead>
              <TableHead>操作者</TableHead>
              <TableHead>机构</TableHead>
              <TableHead>动作</TableHead>
              <TableHead>对象</TableHead>
              <TableHead>摘要</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.rows.map((row) => (
              <TableRow key={row.log.id}>
                <TableCell
                  className="whitespace-nowrap text-muted-foreground"
                  title={formatRelative(row.log.created_at)}
                >
                  {formatDateTime(row.log.created_at)}
                </TableCell>
                <TableCell className="whitespace-nowrap">{row.actorName ?? "系统"}</TableCell>
                <TableCell className="whitespace-nowrap">{row.orgName ?? "—"}</TableCell>
                <TableCell className="whitespace-nowrap font-mono text-xs">{row.log.action}</TableCell>
                <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                  {row.log.object_type ? `${row.log.object_type} / ${shortId(row.log.object_id)}` : shortId(row.log.object_id)}
                </TableCell>
                <TableCell className="max-w-96 text-xs text-muted-foreground" title={formatAuditSummary(row.log)}>
                  {formatAuditSummary(row.log)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          共 {list.total.toLocaleString("zh-CN")} 条记录，第 {page} / {totalPages} 页。
        </p>
        <Pagination
          page={page}
          totalPages={totalPages}
          hrefFor={(nextPage) =>
            buildHref("/admin/audit-logs", {
              action: filters.action,
              org: filters.orgId,
              from: filters.from,
              to: filters.to,
              page: nextPage,
            })
          }
        />
      </div>
    </div>
  );
}
