import { SetTrashButton } from "@/features/training-sets/components/set-trash-button";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Alert, Button, PageHeader } from "@yanpb/ui";
import { CoachAccessDenied } from "@/features/problems/components/access-denied";
import { getCoachWorkspace } from "@/features/problems/lib/coach-context";
import { searchProblemsForEditor } from "@/features/problems/lib/queries";
import { TrainingSetEditorShell } from "@/features/training-sets/components/editor/editor-shell";
import { versionStatusLabel, visibilityLabel } from "@/features/training-sets/lib/display";
import { loadTrainingSetEditorData } from "@/features/training-sets/lib/queries";
import { getMyMemberships } from "@/lib/auth/session";
import { formatRelative } from "@/lib/format";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "题单编辑器" };

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function TrainingSetEditorPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const workspace = await getCoachWorkspace();
  if (!workspace) {
    const memberships = await getMyMemberships();
    return <CoachAccessDenied memberships={memberships} />;
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  const raw = await searchParams;
  const versionParam =
    typeof raw.version === "string" && UUID_RE.test(raw.version) ? raw.version : undefined;
  const pqRaw = typeof raw.pq === "string" ? raw.pq : "";
  const pq = pqRaw.trim().slice(0, 120);
  const flashError = typeof raw.error === "string" ? raw.error : "";
  const flashOk = typeof raw.ok === "string" ? raw.ok : "";

  const result = await loadTrainingSetEditorData(
    workspace.org.id,
    workspace.userId,
    id,
    versionParam,
  );
  if (result.status === "not_found") notFound();

  if (result.status === "error") {
    return (
      <div className="space-y-6">
        <PageHeader
          title="题单编辑器"
          breadcrumb={[
            { label: "教练工作台", href: "/coach/dashboard" },
            { label: "题单", href: "/coach/training-sets" },
            { label: "编辑器" },
          ]}
        />
        <Alert variant="error" title="题单加载失败">
          {result.message}
        </Alert>
      </div>
    );
  }

  const data = result.data;
  const leftResults = await searchProblemsForEditor(pq);
  const activeVersion = data.activeVersion;

  return (
    <div className="space-y-6">
      <PageHeader
        title={data.set.title}
        description={
          activeVersion
            ? `${data.isOwner ? "我创建的题单" : "机构题单"} · v${activeVersion.version_no} · ${versionStatusLabel(
                activeVersion.status,
              )} · ${visibilityLabel(data.set.visibility)} · 更新于 ${formatRelative(data.set.updated_at)}`
            : `${data.isOwner ? "我创建的题单" : "机构题单"} · ${visibilityLabel(data.set.visibility)} · 还没有版本`
        }
        breadcrumb={[
          { label: "教练工作台", href: "/coach/dashboard" },
          { label: "题单", href: "/coach/training-sets" },
          { label: "编辑器" },
        ]}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/coach/training-sets">返回题单列表</Link>
            </Button>
            {activeVersion?.status === "published" && (
              <Button asChild>
                <Link
                  href={`/coach/assignments/new?org=${workspace.org.id}&version=${activeVersion.id}`}
                >
                  分发此版本
                </Link>
              </Button>
            )}
            {activeVersion?.status === "published" && (
              <Button variant="outline" asChild>
                <Link
                  href={`/coach/contests/new?org=${workspace.org.id}&version=${activeVersion.id}`}
                >
                  用于模拟赛
                </Link>
              </Button>
            )}
            {data.isOwner && <SetTrashButton id={data.set.id} title={data.set.title} />}
            {data.latestPublication?.status === "approved" ? (
              <Button variant="outline" asChild>
                <Link href="/marketplace">查看公开市场</Link>
              </Button>
            ) : null}
          </>
        }
      />

      {data.set.description ? (
        <p className="text-sm text-muted-foreground">{data.set.description}</p>
      ) : null}

      <TrainingSetEditorShell
        data={data}
        leftResults={leftResults}
        pq={pq}
        requestedVersionId={versionParam ?? null}
        flash={{ error: flashError || undefined, ok: flashOk || undefined }}
      />
    </div>
  );
}
