import Link from "next/link";
import { ASSIGNMENT_STATUSES, ASSIGNMENT_STATUS_LABELS } from "@yanpb/shared-types";
import type { Assignment } from "@yanpb/database-types";
import { cn } from "@yanpb/ui";
import { buildQueryString } from "../org-context";

/**
 * 比赛状态筛选（服务端渲染的链接组，避免为纯筛选引入客户端状态）。
 * searchParams：`status`（draft/published/closed/archived）与 `page`。
 */
export function ContestStatusFilter({
  orgId,
  status,
}: {
  orgId: string;
  status?: Assignment["status"];
}) {
  const items: Array<{ value?: Assignment["status"]; label: string }> = [
    { value: undefined, label: "全部" },
    ...ASSIGNMENT_STATUSES.map((value) => ({ value, label: ASSIGNMENT_STATUS_LABELS[value] })),
  ];

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs" role="tablist" aria-label="按状态筛选比赛">
      {items.map((item) => {
        const active = status === item.value;
        return (
          <Link
            key={item.label}
            href={`/coach/contests${buildQueryString({ org: orgId, status: item.value })}`}
            role="tab"
            aria-selected={active}
            className={cn(
              "rounded-md border px-2.5 py-1 transition-colors",
              active
                ? "border-primary bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
