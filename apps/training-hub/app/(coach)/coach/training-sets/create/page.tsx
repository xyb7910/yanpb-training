import Link from "next/link";
import type { Metadata } from "next";
import { Store } from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
} from "@yanpb/ui";
import { CoachAccessDenied } from "@/features/problems/components/access-denied";
import { getCoachWorkspace } from "@/features/problems/lib/coach-context";
import { TrainingSetForm } from "@/features/training-sets/components/training-set-form";
import { getMyMemberships } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "新建题单" };

export default async function CreateTrainingSetPage() {
  const workspace = await getCoachWorkspace();
  if (!workspace) {
    const memberships = await getMyMemberships();
    return <CoachAccessDenied memberships={memberships} />;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="新建题单"
        description="创建后会立即生成 v1 草稿版本并进入三栏编辑器。"
        breadcrumb={[
          { label: "教练工作台", href: "/coach/dashboard" },
          { label: "题单", href: "/coach/training-sets" },
          { label: "新建题单" },
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <CardHeader>
            <CardTitle>题单信息</CardTitle>
            <CardDescription>后续可在编辑器中随时修改标题、描述与可见性。</CardDescription>
          </CardHeader>
          <CardContent>
            <TrainingSetForm key={workspace.org.id} orgId={workspace.org.id} />
          </CardContent>
        </Card>

        <Card className="lg:self-start">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Store className="size-4 text-muted-foreground" />
              从公开市场复制
            </CardTitle>
            <CardDescription>
              浏览已审核上架的公开题单，一键复制到本机构。副本完全独立，并保留来源与许可声明。
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" className="w-full" asChild>
              <Link href="/marketplace">浏览公开市场</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
