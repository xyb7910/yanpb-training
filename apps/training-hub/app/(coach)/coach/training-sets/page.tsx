import { SetTrashButton } from "@/features/training-sets/components/set-trash-button";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { Plus, Trash2 } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  PageHeader,
  Pagination,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@yanpb/ui";
import { CoachAccessDenied } from "@/features/problems/components/access-denied";
import { getCoachWorkspace } from "@/features/problems/lib/coach-context";
import { TrainingSetFiltersBar } from "@/features/training-sets/components/training-set-filters";
import {
  publicationStatusLabel,
  publicationStatusVariant,
  setStatusLabel,
  versionStatusLabel,
  visibilityLabel,
  visibilityVariant,
} from "@/features/training-sets/lib/display";
import {
  buildTrainingSetsHref,
  parseTrainingSetListParams,
} from "@/features/training-sets/lib/list-params";
import { loadTrainingSets } from "@/features/training-sets/lib/queries";
import type { TrainingSetListParams } from "@/features/training-sets/lib/types";
import { getMyMemberships } from "@/lib/auth/session";
import { formatRelative } from "@/lib/format";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "题单" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function CoachTrainingSetsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const workspace = await getCoachWorkspace();
  if (!workspace) {
    const memberships = await getMyMemberships();
    return <CoachAccessDenied memberships={memberships} />;
  }

  const raw = await searchParams;
  const params = parseTrainingSetListParams(raw);
  const flashError = typeof raw.error === "string" ? raw.error : "";
  const flashOk = typeof raw.ok === "string" ? raw.ok : "";

  return (
    <div className="space-y-6">
      <PageHeader
        title={params.trash ? "题单回收站" : "题单"}
        description={
          params.trash
            ? "这里只显示你在当前机构删除的题单。恢复后可继续使用原有版本。"
            : `${workspace.org.name} 的题单：草稿可编辑，发布后的历史版本永久只读。`
        }
        breadcrumb={[{ label: "教练工作台", href: "/coach/dashboard" }, { label: "题单" }]}
        actions={
          params.trash ? (
            <Button asChild variant="outline">
              <Link href="/coach/training-sets">返回题单列表</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="outline">
                <Link href="/coach/training-sets?trash=1">
                  <Trash2 />
                  回收站
                </Link>
              </Button>
              <Button asChild>
                <Link href="/coach/training-sets/create">
                  <Plus className="size-4" />
                  新建题单
                </Link>
              </Button>
            </>
          )
        }
      />

      {flashError ? (
        <Alert variant="error" title="操作失败">
          {flashError}
        </Alert>
      ) : null}
      {flashOk ? <Alert variant="success">{flashOk}</Alert> : null}

      <Suspense fallback={<TrainingSetsSkeleton />}>
        <TrainingSetsSection userId={workspace.userId} orgId={workspace.org.id} params={params} />
      </Suspense>
    </div>
  );
}

async function TrainingSetsSection({
  orgId,
  userId,
  params,
}: {
  orgId: string;
  userId: string;
  params: TrainingSetListParams;
}) {
  const result = await loadTrainingSets(orgId, userId, params);

  if (!result.ok) {
    return (
      <Alert variant="error" title="题单加载失败">
        {result.message}
      </Alert>
    );
  }

  const data = result.data;
  if (params.page > data.totalPages) redirect(buildTrainingSetsHref(params, data.totalPages));

  return (
    <div className="space-y-4">
      <TrainingSetFiltersBar key={buildTrainingSetsHref(params)} params={data.params} />

      {data.rows.length === 0 && params.trash ? (
        <EmptyState
          title={params.q || params.visibility ? "没有匹配的题单" : "回收站为空"}
          description="删除的题单可以在这里恢复。"
        />
      ) : data.rows.length === 0 ? (
        <EmptyState
          title={data.params.q || data.params.visibility ? "没有匹配的题单" : "还没有题单"}
          description={
            data.params.q || data.params.visibility
              ? "试试调整搜索或可见性筛选。"
              : "创建第一份题单：录入题目 → 建立分组 → 发布版本 → 分发任务。"
          }
          action={
            <Button asChild>
              <Link href="/coach/training-sets/create">新建题单</Link>
            </Button>
          }
        />
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            共 {data.total} 个题单 · 第 {data.params.page} / {data.totalPages} 页
          </p>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>题单</TableHead>
                <TableHead className="w-32">作者</TableHead>
                <TableHead className="w-40">当前版本 / 题目数</TableHead>
                <TableHead className="w-32">可见性</TableHead>
                <TableHead className="w-28">上架状态</TableHead>
                <TableHead className="w-32">{params.trash ? "删除时间" : "更新时间"}</TableHead>
                <TableHead className="sticky right-0 bg-card text-right">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map((row) => (
                <TableRow key={row.set.id}>
                  <TableCell className="max-w-md">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {params.trash ? (
                        <span>{row.set.title}</span>
                      ) : (
                        <Link
                          href={`/coach/training-sets/${row.set.id}`}
                          className="font-medium hover:text-primary hover:underline"
                        >
                          {row.set.title}
                        </Link>
                      )}
                      {row.set.status === "archived" ? (
                        <Badge variant="outline">{setStatusLabel(row.set.status)}</Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                      {row.set.description ?? "暂无描述"}
                    </p>
                  </TableCell>
                  <TableCell className="text-sm">
                    {row.authorName ?? (row.isMine ? "我" : "其他教练")}
                  </TableCell>
                  <TableCell className="text-sm">
                    {row.version ? (
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span>v{row.version.version_no}</span>
                        <Badge variant="outline">{versionStatusLabel(row.version.status)}</Badge>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">无版本</span>
                    )}
                    <p className="mt-0.5 text-xs text-muted-foreground">{row.itemCount} 道题</p>
                    {!params.trash && row.version?.status === "published" && (
                      <Link
                        className="inline-flex py-2 font-medium text-primary hover:underline"
                        href={`/coach/assignments/new?org=${orgId}&version=${row.version.id}`}
                      >
                        分发任务
                      </Link>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={visibilityVariant(row.set.visibility)}>
                      {visibilityLabel(row.set.visibility)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {row.latestPublication ? (
                      <Badge variant={publicationStatusVariant(row.latestPublication.status)}>
                        {publicationStatusLabel(row.latestPublication.status)}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">未上架</span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatRelative(row.set.updated_at)}
                  </TableCell>
                  <TableCell className="sticky right-0 bg-card text-right">
                    {row.isMine ? (
                      <SetTrashButton id={row.set.id} title={row.set.title} params={params} />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <Pagination
            page={data.params.page}
            totalPages={data.totalPages}
            hrefFor={(page) => buildTrainingSetsHref(data.params, page)}
          />
        </>
      )}
    </div>
  );
}

function TrainingSetsSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-80 w-full" />
    </div>
  );
}
