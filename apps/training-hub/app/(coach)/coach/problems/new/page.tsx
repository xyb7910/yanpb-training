import Link from "next/link";
import type { Metadata } from "next";
import { Alert, Button, Card, CardContent, PageHeader } from "@yanpb/ui";
import { CoachAccessDenied } from "@/features/problems/components/access-denied";
import { ProblemForm } from "@/features/problems/components/problem-form";
import { getCoachWorkspace } from "@/features/problems/lib/coach-context";
import { loadOjPlatforms } from "@/features/problems/lib/queries";
import { getMyMemberships } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "录入题目" };

export default async function NewProblemPage() {
  const workspace = await getCoachWorkspace();
  if (!workspace) {
    const memberships = await getMyMemberships();
    return <CoachAccessDenied memberships={memberships} />;
  }

  const platformsResult = await loadOjPlatforms();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="录入题目"
        description="统一题库为平台级共享；录入后所有机构的教练都可以引用该题目。"
        breadcrumb={[
          { label: "教练工作台", href: "/coach/dashboard" },
          { label: "题库", href: "/coach/problems" },
          { label: "录入题目" },
        ]}
        actions={
          <Button variant="outline" asChild>
            <Link href="/coach/problems/import">改为批量导入</Link>
          </Button>
        }
      />

      <Card>
        <CardContent className="p-5">
          {platformsResult.ok ? (
            <ProblemForm platforms={platformsResult.platforms} />
          ) : (
            <Alert variant="error" title="无法加载 OJ 平台">
              {platformsResult.message}
            </Alert>
          )}
        </CardContent>
      </Card>

      <Alert variant="info" title="录入约定">
        只填写自写摘要/提示，不要粘贴第三方完整题面；题目链接必须属于所选 OJ 平台的域名（SSRF
        白名单在服务端校验）。
      </Alert>
    </div>
  );
}
