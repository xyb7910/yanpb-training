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
  const loaded = await loadAssignmentFormOptions(orgId);
  // 同一份表单实例的幂等键：提交重试时 RPC 依据 audit_logs 去重，避免重复创建任务。
  const idempotencyKey = crypto.randomUUID();

  return (
    <div className="space-y-5">
      <PageHeader
        title="新建训练任务"
        description="选择题单版本与发布对象，创建后可继续组题、发布与跟踪完成率。"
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
          {loaded.data.classes.length === 0 ? (
            <Alert variant="warning" title="当前机构还没有班级">
              你可以在「机构管理 →
              班级」创建班级并加入学生后再发布任务；也可以直接指定学生（若可管理班级为空则无法选人）。
            </Alert>
          ) : null}
          <AssignmentForm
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
        </>
      )}
    </div>
  );
}
