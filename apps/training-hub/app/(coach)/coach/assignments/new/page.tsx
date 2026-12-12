import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Alert, Button, PageHeader } from "@yanpb/ui";
import { requireUser } from "@/lib/auth/session";
import {
  readSearchParam,
  resolveCoachingOrg,
  type SearchParamsInput,
} from "@/features/assignments/org-context";
import { loadAssignmentFormOptions } from "@/features/assignments/queries";
import { AssignmentForm } from "@/features/assignments/components/assignment-form";
import {
  CoachOrgBar,
  NoCoachingOrgState,
  QueryErrorState,
} from "@/features/assignments/components/states";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "新建训练任务" };

type PageProps = {
  searchParams: Promise<SearchParamsInput>;
};

export default async function NewAssignmentPage({ searchParams }: PageProps) {
  await requireUser();
  const sp = await searchParams;
  const ctx = await resolveCoachingOrg({ orgParam: readSearchParam(sp, "org") });

  if (!ctx) {
    return (
      <div className="space-y-4">
        <PageHeader title="新建训练任务" />
        <NoCoachingOrgState />
      </div>
    );
  }

  const orgId = ctx.membership.orgId;
  const requested = readSearchParam(sp, "version");
  const loaded = await loadAssignmentFormOptions(orgId, requested);
  // 同一份表单实例的幂等键：提交重试时 RPC 依据 audit_logs 去重，避免重复创建任务。
  const idempotencyKey = crypto.randomUUID();

  return (
    <div className="space-y-5">
      <PageHeader
        title="新建训练任务"
        description="选择已发布的题单版本，指定班级或学生，再保存草稿或直接发布。"
        breadcrumb={[
          { label: "教练工作台" },
          { label: "训练任务", href: `/coach/assignments?org=${orgId}` },
          { label: "新建" },
        ]}
        actions={
          <Button variant="outline" asChild>
            <Link href={`/coach/assignments?org=${orgId}`}>
              <ArrowLeft className="size-4" />
              返回列表
            </Link>
          </Button>
        }
      />
      <CoachOrgBar ctx={ctx} basePath="/coach/assignments/new" />

      {"error" in loaded ? (
        <QueryErrorState
          title="无法加载创建向导"
          message={loaded.error}
          backHref={`/coach/assignments?org=${orgId}`}
        />
      ) : (
        <>
          {!loaded.data.classes.length && (
            <Alert variant="warning" title="先准备接收任务的班级">
              <Link className="underline" href={`/org/${ctx.membership.slug}/classes`}>
                前往班级管理
              </Link>
              ，创建班级并加入学生后再分发。
            </Alert>
          )}
          {!loaded.data.sourceVersions.length && (
            <Alert variant="info" title="还没有可分发的题单">
              <Link className="underline" href="/coach/training-sets">
                前往题单管理
              </Link>
              ，添加题目并发布版本后点击「分发此版本」。
            </Alert>
          )}
          {requested && !loaded.data.sourceVersions.some((v) => v.versionId === requested) && (
            <Alert variant="warning">所选版本不可用，请重新选择本机构的已发布版本。</Alert>
          )}
          {loaded.data.classes.length > 0 && loaded.data.sourceVersions.length > 0 && (
            <AssignmentForm
              key={orgId + ":" + requested}
              initialVersionId={requested}
              orgId={orgId}
              idempotencyKey={idempotencyKey}
              classes={loaded.data.classes.map(({ classRow }) => ({
                id: classRow.id,
                name: classRow.name,
                term: classRow.term,
              }))}
              students={loaded.data.students}
              sourceVersions={loaded.data.sourceVersions.map((version) => ({
                versionId: version.versionId,
                setTitle: version.setTitle,
                versionNo: version.versionNo,
                titleSnapshot: version.titleSnapshot,
                publishedAt: version.publishedAt,
                itemCount: version.itemCount,
              }))}
            />
          )}
        </>
      )}
    </div>
  );
}
