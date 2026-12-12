import { Building2, ClipboardList, Store, Users } from "lucide-react";
import {
  Alert,
  BarChart,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  PageHeader,
  StatCard,
} from "@yanpb/ui";
import { requirePlatformStaff } from "@/lib/auth/session";
import { getAdminReportData } from "@/features/admin/queries";

export const dynamic = "force-dynamic";

const METRICS = [
  { key: "organizations", title: "新增机构", description: "按机构创建时间统计" },
  { key: "users", title: "新增用户", description: "按 profile 创建时间统计" },
  { key: "publications", title: "上架题单", description: "已通过审核的上架记录" },
  { key: "assignments", title: "新增任务", description: "按任务创建时间统计" },
] as const;

export default async function AdminReportsPage() {
  await requirePlatformStaff();
  const report = await getAdminReportData();

  const hasAnyData =
    report.totals.organizations + report.totals.users + report.totals.publications + report.totals.assignments > 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="平台报表"
        description="近 6 个月平台关键指标趋势（按 Asia/Shanghai 自然月聚合）。"
        breadcrumb={[{ label: "平台管理" }, { label: "报表" }]}
      />

      {report.error ? (
        <Alert variant="error" title="部分指标数据加载失败">
          {report.error}
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="新增机构（6 个月）" value={report.totals.organizations.toLocaleString("zh-CN")} icon={<Building2 className="size-4" />} />
        <StatCard label="新增用户（6 个月）" value={report.totals.users.toLocaleString("zh-CN")} icon={<Users className="size-4" />} />
        <StatCard label="上架题单（6 个月）" value={report.totals.publications.toLocaleString("zh-CN")} icon={<Store className="size-4" />} />
        <StatCard label="新增任务（6 个月）" value={report.totals.assignments.toLocaleString("zh-CN")} icon={<ClipboardList className="size-4" />} />
      </div>

      {!hasAnyData && !report.error ? (
        <EmptyState
          title="暂无趋势数据"
          description="最近 6 个月还没有新增机构、用户、上架题单或任务；产生数据后这里会自动出现趋势图。"
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {METRICS.map((metric) => (
            <Card key={metric.key}>
              <CardHeader>
                <CardTitle>{metric.title}</CardTitle>
                <CardDescription>{metric.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <BarChart
                  data={report.buckets.map((bucket) => ({
                    label: bucket.label,
                    value: bucket[metric.key],
                  }))}
                  emptyLabel="该指标近 6 个月无数据"
                />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
