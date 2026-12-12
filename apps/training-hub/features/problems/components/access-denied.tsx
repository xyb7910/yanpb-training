import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { ORG_ROLE_LABELS } from "@yanpb/shared-types";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@yanpb/ui";
import type { MembershipSummary } from "@/lib/auth/session";

/**
 * Shown when the signed-in user cannot act as a coach in any organization.
 * Server-side RLS remains the final authority; this is the display-level gate.
 */
export function CoachAccessDenied({ memberships }: { memberships: MembershipSummary[] }) {
  const hasMemberships = memberships.length > 0;

  return (
    <div className="grid min-h-dvh place-items-center bg-background px-4">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <div className="mb-1 grid size-10 place-items-center rounded-full bg-warning/15 text-warning">
            <ShieldCheck className="size-5" />
          </div>
          <CardTitle>无法进入教练工作台</CardTitle>
          <CardDescription>
            {hasMemberships
              ? "教练工作台需要机构所有者、管理员或教练角色。当前账号在已加入的机构中没有这些角色。"
              : "你还没有加入任何机构。教练工作台需要你属于一个机构，并拥有所有者、管理员或教练角色。"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {hasMemberships ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">我的机构与角色</p>
              <ul className="space-y-1.5">
                {memberships.map((membership) => (
                  <li
                    key={membership.orgId}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="truncate">{membership.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {ORG_ROLE_LABELS[membership.role]}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                如果你是助教或学生，请联系机构管理员调整角色后再访问教练工作台。
              </p>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {hasMemberships ? (
              <Button asChild>
                <Link href={`/org/${memberships[0]?.slug ?? ""}/dashboard`}>返回机构主页</Link>
              </Button>
            ) : null}
            <Button variant={hasMemberships ? "outline" : "default"} asChild>
              <Link href="/org/new">创建机构</Link>
            </Button>
            <Button variant="ghost" asChild>
              <Link href="/student/home">返回学生端</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
