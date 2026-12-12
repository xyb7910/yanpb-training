"use client";

import { switchWorkspace } from "@/lib/auth/actions";
import { usePathname, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import Link from "next/link";
import { ChevronsUpDown, Plus } from "lucide-react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@yanpb/ui";
import { ORG_ROLE_LABELS } from "@yanpb/shared-types";
import type { MembershipSummary } from "@/lib/auth/session";
import { cn } from "@yanpb/ui";

export function OrgSwitcher({
  current,
  memberships,
  className,
}: {
  current?: { name: string; slug: string } | null;
  memberships: MembershipSummary[];
  className?: string;
}) {
  const pathname = usePathname();
  const query = useSearchParams();
  const [pending, startTransition] = useTransition();
  const coachPage = pathname.startsWith("/coach/");
  const explicitOrg =
    coachPage &&
    ["/coach/assignments", "/coach/submissions", "/coach/contests", "/coach/analytics"].some(
      (path) => pathname === path || pathname.startsWith(path + "/"),
    )
      ? query.get("org")
      : null;
  const displayed = explicitOrg
    ? memberships.find((m) => m.orgId === explicitOrg && m.role !== "student")
    : current;
  const destination = coachPage ? pathname.split("/").slice(0, 3).join("/") : "/org";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          className={cn("h-auto w-full justify-between px-3 py-2 text-left", className)}
          aria-label="切换机构"
          disabled={pending}
        >
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium">
              {pending ? "切换中…" : (displayed?.name ?? "选择机构")}
            </span>
            <span className="truncate text-[11px] text-muted-foreground">
              {displayed
                ? `/${displayed.slug}`
                : memberships.length
                  ? `已加入 ${memberships.length} 个机构`
                  : "尚未加入任何机构"}
            </span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>我的机构</DropdownMenuLabel>
        {memberships.length === 0 ? (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">还没有加入任何机构</p>
        ) : (
          memberships.map((m) => (
            <DropdownMenuItem
              key={m.orgId}
              className="flex w-full flex-col items-start gap-0.5"
              onSelect={() => startTransition(() => switchWorkspace(m.orgId, destination))}
            >
              <span className="truncate text-sm">{m.name}</span>
              <span className="text-[11px] text-muted-foreground">{ORG_ROLE_LABELS[m.role]}</span>
            </DropdownMenuItem>
          ))
        )}
        <DropdownMenuSeparator />
        {coachPage && displayed && (
          <DropdownMenuItem asChild>
            <Link href={`/org/${displayed.slug}/dashboard`}>管理当前机构</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link href="/org/new" className="flex items-center gap-2">
            <Plus className="size-4" />
            创建新的机构
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
