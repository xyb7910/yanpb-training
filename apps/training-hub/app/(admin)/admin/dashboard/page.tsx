import Link from "next/link";
import { Building2, CheckCircle2, Clock, Store, Users } from "lucide-react";
import {
  Alert,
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
import { requirePlatformStaff } from "@/lib/auth/session";
import { formatDateTime, formatRelative } from "@/lib/format";
import { formatAuditSummary, shortId } from "@/features/admin/display";
import { getAdminDashboardData, type AdminDashboardData } from "@/features/admin/queries";

export const dynamic = "force-dynamic";

function countText(value: number | null): string {
  return value === null ? "—" : value.toLocaleString("zh-CN");
}

const QUICK_LINKS: Array<{ href: string; title: string; description: string }> = [
  { href: "/admin/organizations", title: "机构管理", description: "搜索机构、查看班级/成员规模、停用或启用机构。" },
  { href: "/admin/users", title: "用户与平台角色", description: "检索账号、查看所属机构、授予或撤销 support 角色。" },
  { href: "/admin/marketplace", title: "市场审核", description: "审核题单上架申请，通过或驳回并填写审核备注。" },
  { href: "/admin/reports", title: "平台报表", description: "近 6 个月新增机构、用户、上架题单与任务趋势。" },
  { href: "/admin/audit-logs", title: "审计日志", description: "查询平台敏感操作记录，并导出 CSV（最多 5000 行）。" },
];

function RecentAuditTable({ data }: { data: AdminDashboardData }) {
  if (data.recentAudits.length === 0) {
    return (
      <EmptyState
        title="暂无审计记录"
        description="平台还没有记录到敏感操作。机构停用、市场审核等操作会写入审计日志。"
      />
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>时间</TableHead>
          <TableHead>操作者</TableHead>
          <TableHead>机构</TableHead>
          <TableHead>动作</TableHead>
          <TableHead>对象</TableHead>
          <TableHead className="hidden xl:table-cell">摘要</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.recentAudits.map((entry) => (
          <TableRow key={entry.log.id}>
            <TableCell className="whitespace-nowrap text-muted-foreground" title={formatRelative(entry.log.created_at)}>
              {formatDateTime(entry.log.created_at)}
            </TableCell>
            <TableCell className="whitespace-nowrap">{entry.actorName ?? "系统"}</TableCell>
            <TableCell className="whitespace-nowrap">{entry.orgName ?? "—"}</TableCell>
            <TableCell className="whitespace-nowrap font-mono text-xs">{entry.log.action}</TableCell>
            <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
              {entry.log.object_type ? `${entry.log.object_type} / ${shortId(entry.log.object_id)}` : shortId(entry.log.object_id)}
            </TableCell>
            <TableCell className="hidden max-w-80 truncate text-xs text-muted-foreground xl:table-cell">
              {formatAuditSummary(entry.log)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export default async function AdminDashboardPage() {
  await requirePlatformStaff();
  const data = await getAdminDashboardData();

  return (
    <div className="space-y-6">
      <PageHeader
        title="平台概览"
        description="平台级运营概况：机构与用户规模、公开市场审核队列，以及最近的敏感操作审计。"
        breadcrumb={[{ label: "平台管理" }, { label: "概览" }]}
      />

      {data.error ? (
        <Alert variant="error" title="部分数据加载失败">
          {data.error}
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="机构总数" value={countText(data.organizationTotal)} icon={<Building2 className="size-4" />} />
        <StatCard label="活跃机构" value={countText(data.organizationActive)} icon={<CheckCircle2 className="size-4" />} />
        <StatCard label="用户总数" value={countText(data.userTotal)} icon={<Users className="size-4" />} />
        <StatCard
          label="公开上架题单"
          value={countText(data.approvedPublicationTotal)}
          icon={<Store className="size-4" />}
          hint="已通过审核的上架记录数"
        />
        <StatCard
          label="待审上架"
          value={countText(data.pendingPublicationTotal)}
          icon={<Clock className="size-4" />}
          hint="等待平台审核"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div className="space-y-1">
              <CardTitle>最近审计记录</CardTitle>
              <CardDescription>最近 8 条平台敏感操作（只追加，不可修改）。</CardDescription>
            </div>
            <Link href="/admin/audit-logs" className="text-xs text-primary hover:underline">
              查看全部
            </Link>
          </CardHeader>
          <CardContent>
            <RecentAuditTable data={data} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>快捷入口</CardTitle>
            <CardDescription>常用平台管理操作。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {QUICK_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="block rounded-md border border-border p-3 transition-colors hover:border-primary/40 hover:bg-muted/50"
              >
                <p className="text-sm font-medium">{link.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{link.description}</p>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
