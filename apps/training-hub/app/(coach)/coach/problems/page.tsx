import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { Plus, Upload } from "lucide-react";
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
import { ProblemFiltersBar } from "@/features/problems/components/problem-filters";
import { getCoachWorkspace } from "@/features/problems/lib/coach-context";
import { difficultyInternalLabel, ojPlatformLabel } from "@/features/problems/lib/display";
import {
  buildProblemsHref,
  parseProblemFilters,
  type ProblemFilters,
} from "@/features/problems/lib/filters";
import { loadProblemsPage } from "@/features/problems/lib/queries";
import { getMyMemberships } from "@/lib/auth/session";
import { formatRelative } from "@/lib/format";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "题库" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function CoachProblemsPage({ searchParams }: { searchParams: SearchParams }) {
  const workspace = await getCoachWorkspace();
  if (!workspace) {
    const memberships = await getMyMemberships();
    return <CoachAccessDenied memberships={memberships} />;
  }

  const raw = await searchParams;
  const filters = parseProblemFilters(raw);
  const created = typeof raw.created === "string" ? raw.created : "";

  return (
    <div className="space-y-6">
      <PageHeader
        title="题库"
        description={`平台统一题库，所有机构共享引用；当前机构：${workspace.org.name}。`}
        breadcrumb={[{ label: "教练工作台", href: "/coach/dashboard" }, { label: "题库" }]}
        actions={
          <>
            <Button asChild>
              <Link href="/coach/problems/new">
                <Plus className="size-4" />
                录入题目
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/coach/problems/import">
                <Upload className="size-4" />
                批量导入
              </Link>
            </Button>
          </>
        }
      />

      {created ? (
        <Alert variant="success" title="题目已录入">
          编号 <span className="font-mono">{created}</span> 已加入统一题库。
        </Alert>
      ) : null}

      <Suspense fallback={<ProblemsSkeleton />}>
        <ProblemsSection filters={filters} />
      </Suspense>
    </div>
  );
}

async function ProblemsSection({ filters }: { filters: ProblemFilters }) {
  const result = await loadProblemsPage(filters);

  if (!result.ok) {
    return (
      <Alert variant="error" title="题库加载失败">
        {result.message}
      </Alert>
    );
  }

  const data = result.data;

  return (
    <div className="space-y-4">
      <ProblemFiltersBar
        filters={data.filters}
        platforms={data.platforms}
        tagOptions={data.tagOptions}
      />

      {data.rows.length === 0 ? (
        <EmptyState
          title="没有找到题目"
          description={
            data.filters.q || data.filters.platform || data.filters.difficulty || data.filters.tag
              ? "试试调整搜索或筛选条件。"
              : "题库还是空的，先录入题目或粘贴 OJ 链接批量导入。"
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild>
                <Link href="/coach/problems/new">录入题目</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href="/coach/problems/import">批量导入</Link>
              </Button>
            </div>
          }
        />
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            共 {data.total} 道题 · 第 {data.page} / {data.totalPages} 页
          </p>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-36">平台 / 编号</TableHead>
                <TableHead>题目</TableHead>
                <TableHead className="w-40">难度</TableHead>
                <TableHead className="w-64">标签</TableHead>
                <TableHead className="w-32">更新时间</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map(({ problem, platform, tags }) => (
                <TableRow key={problem.id}>
                  <TableCell>
                    <div className="space-y-1">
                      <Badge variant="outline">
                        {ojPlatformLabel(platform?.key, platform?.name)}
                      </Badge>
                      <p className="font-mono text-xs text-muted-foreground">
                        {problem.external_id}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell className="max-w-md">
                    <a
                      href={problem.url}
                      target="_blank"
                      rel="noreferrer"
                      className="line-clamp-2 font-medium hover:text-primary hover:underline"
                    >
                      {problem.title}
                    </a>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {problem.summary ? problem.summary.slice(0, 60) : "平台统一题库"}
                    </p>
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1 text-xs">
                      <p>{difficultyInternalLabel(problem.difficulty_internal)}</p>
                      <p className="text-muted-foreground">
                        {problem.difficulty_original ?? "原始难度未填写"}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {tags.slice(0, 3).map((tag) => (
                        <Badge key={tag.id} variant="secondary">
                          {tag.name}
                        </Badge>
                      ))}
                      {tags.length > 3 ? <Badge variant="outline">+{tags.length - 3}</Badge> : null}
                      {problem.competition_tags.slice(0, 2).map((tag) => (
                        <Badge key={tag} variant="outline">
                          {tag}
                        </Badge>
                      ))}
                      {tags.length === 0 && problem.competition_tags.length === 0 ? (
                        <span className="text-xs text-muted-foreground">—</span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatRelative(problem.updated_at)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            hrefFor={(page) => buildProblemsHref(data.filters, page)}
          />
        </>
      )}
    </div>
  );
}

function ProblemsSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-80 w-full" />
    </div>
  );
}
