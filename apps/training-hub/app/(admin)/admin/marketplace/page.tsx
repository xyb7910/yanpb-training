import Link from "next/link";
import { isPlatformAdmin } from "@yanpb/auth-helpers";
import {
  LICENSE_LABELS,
  PAGE_SIZE,
  PUBLICATION_STATUS_LABELS,
  PUBLICATION_STATUS_VARIANTS,
} from "@yanpb/shared-types";
import {
  Alert,
  Badge,
  Button,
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
import { requirePlatformStaff } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import { PublicationReviewDialog } from "@/features/admin/components/publication-review-dialog";
import { StatusFilter } from "@/features/admin/components/status-filter";
import { truncate } from "@/features/admin/display";
import {
  buildHref,
  readPage,
  readPublicationStatusFilter,
  type SearchParamsRecord,
} from "@/features/admin/params";
import { listAdminPublications } from "@/features/admin/queries";

export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<SearchParamsRecord> };

const STATUS_OPTIONS = [
  { value: "pending_review", label: "待审核" },
  { value: "approved", label: "已上架" },
  { value: "rejected", label: "已驳回" },
  { value: "withdrawn", label: "已下架" },
  { value: "draft", label: "草稿" },
  { value: "all", label: "全部" },
];

export default async function AdminMarketplacePage({ searchParams }: PageProps) {
  const { roles } = await requirePlatformStaff();
  const params = await searchParams;

  const status = readPublicationStatusFilter(params);
  const page = readPage(params);
  const canWrite = isPlatformAdmin(roles);

  const list = await listAdminPublications({ status, page });
  const totalPages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));
  const listHref = (overrides: Record<string, string | number | undefined | null>) =>
    buildHref("/admin/marketplace", { status, page, ...overrides });

  return (
    <div className="space-y-6">
      <PageHeader
        title="市场审核"
        description="题单公开上架审核。默认展示待审核队列；通过后题单会出现在公开市场，驳回时必须填写原因。"
        breadcrumb={[{ label: "平台管理" }, { label: "市场审核" }]}
      />

      {!canWrite ? (
        <Alert variant="info" title="当前为只读模式">
          support 角色可以查看上架记录与审核历史，但审核按钮已隐藏，且服务端会拒绝写入。
        </Alert>
      ) : null}

      {list.error ? (
        <Alert variant="error" title="上架记录加载失败">
          {list.error}
        </Alert>
      ) : null}

      <StatusFilter
        options={STATUS_OPTIONS}
        current={status}
        hrefFor={(value) => listHref({ status: value, page: 1 })}
      />

      {list.rows.length === 0 && !list.error ? (
        <EmptyState
          title={status === "pending_review" ? "没有待审核的上架申请" : "没有上架记录"}
          description={
            status === "pending_review"
              ? "教练提交上架申请后会出现在这里。可以切换到「全部」查看历史记录。"
              : "当前筛选条件下没有上架记录，尝试切换状态筛选。"
          }
          action={
            status === "pending_review" ? (
              <Button variant="outline" asChild>
                <Link href={listHref({ status: "all", page: 1 })}>查看全部记录</Link>
              </Button>
            ) : (
              <Button variant="outline" asChild>
                <Link href={listHref({ status: "pending_review", page: 1 })}>返回待审核队列</Link>
              </Button>
            )
          }
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>题单</TableHead>
              <TableHead>机构 / 作者</TableHead>
              <TableHead>许可</TableHead>
              <TableHead>版本 / 题目数</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>提交时间</TableHead>
              <TableHead>审核记录</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.rows.map((row) => {
              const publication = row.publication;
              return (
                <TableRow key={publication.id}>
                  <TableCell className="max-w-72">
                    <p className="font-medium" title={publication.title}>
                      {publication.title}
                    </p>
                    <p className="text-xs text-muted-foreground" title={publication.summary ?? undefined}>
                      {publication.summary ? truncate(publication.summary, 60) : "（无摘要）"}
                    </p>
                    {row.trainingSetTitle && row.trainingSetTitle !== publication.title ? (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        来源题单：{truncate(row.trainingSetTitle, 40)}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <p>{row.orgName ?? "—"}</p>
                    <p className="text-xs text-muted-foreground">{row.ownerName ?? "—"}</p>
                  </TableCell>
                  <TableCell className="max-w-56 text-xs text-muted-foreground">
                    {LICENSE_LABELS[publication.license]}
                  </TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">
                    <p>v{row.versionNo ?? "—"}</p>
                    <p className="text-xs text-muted-foreground">{row.problemCount ?? "—"} 题</p>
                  </TableCell>
                  <TableCell>
                    <Badge variant={PUBLICATION_STATUS_VARIANTS[publication.status]}>
                      {PUBLICATION_STATUS_LABELS[publication.status]}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateTime(publication.submitted_at ?? publication.created_at)}
                  </TableCell>
                  <TableCell className="max-w-64 text-xs text-muted-foreground">
                    {publication.reviewed_at ? (
                      <>
                        <p>
                          {row.reviewerName ?? "平台审核"} · {formatDateTime(publication.reviewed_at)}
                        </p>
                        {publication.review_note ? (
                          <p className="mt-0.5" title={publication.review_note}>
                            {truncate(publication.review_note, 60)}
                          </p>
                        ) : null}
                      </>
                    ) : (
                      "尚未审核"
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-2">
                      {publication.status === "pending_review" && canWrite ? (
                        <PublicationReviewDialog publicationId={publication.id} title={publication.title} />
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {publication.status === "pending_review" ? "只读" : "已处理"}
                        </span>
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
          共 {list.total.toLocaleString("zh-CN")} 条上架记录，第 {page} / {totalPages} 页。
        </p>
        <Pagination page={page} totalPages={totalPages} hrefFor={(nextPage) => listHref({ page: nextPage })} />
      </div>
    </div>
  );
}
