import Link from "next/link";
import type { Metadata } from "next";
import { Button, Card, CardContent, PageHeader } from "@yanpb/ui";
import { CoachAccessDenied } from "@/features/problems/components/access-denied";
import { ImportWizard } from "@/features/problems/components/import-wizard";
import { getCoachWorkspace } from "@/features/problems/lib/coach-context";
import { getMyMemberships } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "批量导入题目" };

export default async function ImportProblemsPage() {
  const workspace = await getCoachWorkspace();
  if (!workspace) {
    const memberships = await getMyMemberships();
    return <CoachAccessDenied memberships={memberships} />;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="批量导入题目"
        description="粘贴多个 OJ 题目链接，服务端解析平台与编号，按 (平台, 编号) 去重后批量入库。"
        breadcrumb={[
          { label: "教练工作台", href: "/coach/dashboard" },
          { label: "题库", href: "/coach/problems" },
          { label: "批量导入" },
        ]}
        actions={
          <Button variant="outline" asChild>
            <Link href="/coach/problems/new">手动录入单题</Link>
          </Button>
        }
      />

      <Card>
        <CardContent className="p-5">
          <ImportWizard />
        </CardContent>
      </Card>
    </div>
  );
}
