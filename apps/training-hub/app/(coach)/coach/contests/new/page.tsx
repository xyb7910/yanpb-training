import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Alert, Button, EmptyState, PageHeader } from "@yanpb/ui";
import { requireUser } from "@/lib/auth/session";
import { readSearchParam, resolveContestOrg, type SearchParamsInput } from "@/features/contests/org-context";
import { loadContestFormOptions } from "@/features/contests/queries";
import { defaultContestStartAt } from "@/features/contests/datetime";
import { CoachOrgBar, NoContestOrgState, QueryErrorState } from "@/features/contests/components/states";
import { ContestCreateForm } from "@/features/contests/components/contest-create-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "新建模拟赛" };

type PageProps = {
  searchParams: Promise<SearchParamsInput>;
};

export default async function NewContestPage({ searchParams }: PageProps) {
  await requireUser();
  const sp = await searchParams;
  const ctx = await resolveContestOrg({ orgParam: readSearchParam(sp, "org") });

  if (!ctx) {
    return (
      <div className="space-y-4">
        <PageHeader title="新建模拟赛" />
        <NoContestOrgState />
      </div>
    );
  }

  const orgId = ctx.membership.orgId;
  const loaded = await loadContestFormOptions(orgId);

  return (
    <div className="space-y-5">
      <PageHeader
        title="新建模拟赛"
        description="选题单版本与参赛班级，设置比赛时间与计分规则；创建后立即发布并开始倒计时。"
        breadcrumb={[
          { label: "教练工作台" },
          { label: "模拟赛", href: `/coach/contests?org=${orgId}` },
          { label: "新建" },
        ]}
        actions={
          <Button variant="outline" asChild>
            <Link href={`/coach/contests?org=${orgId}`}>
              <ArrowLeft className="size-4" />
              返回列表
            </Link>
          </Button>
        }
      />
      <CoachOrgBar ctx={ctx} basePath="/coach/contests" />

      {"error" in loaded ? (
        <QueryErrorState
          title="无法加载创建向导"
          message={loaded.error}
          backHref={`/coach/contests?org=${orgId}`}
        />
      ) : (
        <>
          {loaded.data.classes.length === 0 ? (
            <Alert variant="warning" title="当前机构还没有可管理的班级">
              请先在「机构管理 → 班级」创建班级并加入学生，再创建模拟赛。
            </Alert>
          ) : null}
          {loaded.data.sourceVersions.length === 0 ? (
            <Alert variant="warning" title="没有可用的已发布题单版本">
              模拟赛必须基于已发布的题单版本；请先到「题单」发布一个版本。
            </Alert>
          ) : null}

          {loaded.data.classes.length === 0 && loaded.data.sourceVersions.length === 0 ? (
            <EmptyState
              title="暂时无法创建模拟赛"
              description="需要至少一个可管理班级和一个已发布题单版本。"
              action={
                <Button variant="outline" asChild>
                  <Link href={`/coach/contests?org=${orgId}`}>返回比赛列表</Link>
                </Button>
              }
            />
          ) : (
            <ContestCreateForm
              orgId={orgId}
              defaultStartAt={defaultContestStartAt()}
              classes={loaded.data.classes.map(({ classRow }) => ({
                id: classRow.id,
                name: classRow.name,
                term: classRow.term,
              }))}
              sourceVersions={loaded.data.sourceVersions.map((version) => ({
                versionId: version.versionId,
                setTitle: version.setTitle,
                versionNo: version.versionNo,
                titleSnapshot: version.titleSnapshot,
                itemCount: version.itemCount,
                publishedAt: version.publishedAt,
              }))}
            />
          )}
        </>
      )}
    </div>
  );
}
