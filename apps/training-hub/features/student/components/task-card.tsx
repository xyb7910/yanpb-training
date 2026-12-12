import Link from "next/link";
import { CalendarClock, ListChecks } from "lucide-react";
import { Badge, Progress } from "@yanpb/ui";
import { ASSIGNMENT_TYPE_LABELS, ASSIGNMENT_STATUS_LABELS } from "@yanpb/shared-types";
import { formatDateTime } from "@/lib/format";
import type { TaskListItem } from "../queries";
import { AssignmentTypeBadge, RecipientStatusBadge } from "./status-badges";

/** 任务卡片：任务列表与首页近期任务共用（服务端组件）。 */
export function TaskCard({ item }: { item: TaskListItem }) {
  const { recipient, assignment, progress } = item;
  const itemsTotal = progress?.items_total ?? 0;
  const itemsAccepted = progress?.items_accepted ?? 0;
  const percent = Math.round((progress?.completion_ratio ?? 0) * 100);
  const overdue = assignment.due_at ? new Date(assignment.due_at).getTime() < Date.now() : false;
  const done = recipient.status === "completed";

  return (
    <Link
      href={`/student/tasks/${assignment.id}`}
      className="block rounded-lg border border-border bg-card p-4 shadow-sm transition-colors hover:border-primary/40 hover:bg-muted/30"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <AssignmentTypeBadge type={assignment.assignment_type} />
            <RecipientStatusBadge recipient={recipient} assignment={assignment} />
            {assignment.status !== "published" ? (
              <Badge variant="outline">{ASSIGNMENT_STATUS_LABELS[assignment.status]}</Badge>
            ) : null}
          </div>
          <p className="truncate text-sm font-medium">{assignment.title}</p>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <CalendarClock className="size-3.5" />
              {assignment.due_at ? (
                <>
                  截止 {formatDateTime(assignment.due_at)}
                  {overdue && !done ? <span className="text-destructive">（已逾期）</span> : null}
                </>
              ) : (
                "无截止时间"
              )}
            </span>
            <span className="inline-flex items-center gap-1">
              <ListChecks className="size-3.5" />
              {ASSIGNMENT_TYPE_LABELS[assignment.assignment_type]}
            </span>
          </p>
        </div>
        <div className="w-full shrink-0 space-y-1 sm:w-44">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>完成进度</span>
            <span className="tabular-nums">{percent}%</span>
          </div>
          <Progress value={percent} tone={done ? "success" : overdue ? "warning" : "primary"} />
          <p className="text-xs text-muted-foreground tabular-nums">
            {itemsAccepted}/{itemsTotal || 0} 题已验证
            {progress && progress.items_pending_review > 0
              ? ` · ${progress.items_pending_review} 题待审核`
              : ""}
          </p>
        </div>
      </div>
    </Link>
  );
}
