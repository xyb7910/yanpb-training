"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Archive, CheckCircle2, PlayCircle, XCircle } from "lucide-react";
import { toast } from "sonner";
import type { Assignment } from "@yanpb/database-types";
import { Alert, Button } from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { archiveAssignmentAction, updateAssignmentStatusAction } from "../actions";

/**
 * 任务状态操作：发布 / 结束 / 归档。
 * - 发布、结束：RPC `publish_assignment` / `close_assignment`；
 * - 归档：RPC `archive_assignment`（仅 draft/closed；published 需先结束）；
 * 服务端二次校验 isOrgManager，RPC 内 RLS 最终裁决。
 */
export function AssignmentStatusActions({
  assignmentId,
  status,
  canManage,
}: {
  assignmentId: string;
  status: Assignment["status"];
  canManage: boolean;
}) {
  const router = useRouter();
  const [statusState, statusFormAction, statusPending] = useActionState(
    updateAssignmentStatusAction,
    IDLE_ACTION_STATE,
  );
  const [archiveState, archiveFormAction, archivePending] = useActionState(
    archiveAssignmentAction,
    IDLE_ACTION_STATE,
  );

  useEffect(() => {
    if (statusState.status === "success") {
      toast.success(statusState.message ?? "操作成功");
      router.refresh();
    }
  }, [statusState, router]);

  useEffect(() => {
    if (archiveState.status === "success") {
      toast.success(archiveState.message ?? "任务已归档");
      router.refresh();
    }
  }, [archiveState, router]);

  if (!canManage) {
    return (
      <p className="text-xs text-muted-foreground">
        你没有管理该任务的权限（仅机构教练及以上可操作）。
      </p>
    );
  }

  const canArchive = status === "draft" || status === "closed";
  const errorMessage =
    statusState.status === "error"
      ? statusState.message
      : archiveState.status === "error"
        ? archiveState.message
        : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {status === "draft" ? (
          <form action={statusFormAction}>
            <input type="hidden" name="assignment_id" value={assignmentId} />
            <input type="hidden" name="intent" value="publish" />
            <Button type="submit" size="sm" disabled={statusPending || archivePending}>
              <PlayCircle className="size-4" />
              {statusPending ? "发布中…" : "发布任务"}
            </Button>
          </form>
        ) : null}

        {status === "published" ? (
          <form action={statusFormAction}>
            <input type="hidden" name="assignment_id" value={assignmentId} />
            <input type="hidden" name="intent" value="close" />
            <Button
              type="submit"
              size="sm"
              variant="outline"
              disabled={statusPending || archivePending}
            >
              <XCircle className="size-4" />
              {statusPending ? "处理中…" : "结束任务"}
            </Button>
          </form>
        ) : null}

        {canArchive ? (
          <form action={archiveFormAction}>
            <input type="hidden" name="assignment_id" value={assignmentId} />
            <Button
              type="submit"
              size="sm"
              variant="ghost"
              disabled={statusPending || archivePending}
              onClick={(event) => {
                if (!window.confirm("归档后任务不可再变更状态（无撤销入口），确认归档？")) {
                  event.preventDefault();
                }
              }}
            >
              <Archive className="size-4" />
              {archivePending ? "归档中…" : "归档"}
            </Button>
          </form>
        ) : null}

        {status === "published" ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled
            title="已发布任务需先「结束任务」才能归档"
          >
            <Archive className="size-4" />
            归档
          </Button>
        ) : null}

        {status === "archived" ? (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <CheckCircle2 className="size-3.5" />
            已归档，不可再变更状态
          </span>
        ) : null}
      </div>

      {status === "closed" ? (
        <p className="text-xs text-muted-foreground">
          任务已结束：学生不能再提交，已提交记录仍可在审核队列处理；确认无需保留可归档。
        </p>
      ) : null}
      {status === "published" ? (
        <p className="text-xs text-muted-foreground">
          归档前需先「结束任务」（数据库归档 RPC 只接受草稿 / 已结束状态）。
        </p>
      ) : null}

      {errorMessage ? (
        <Alert variant="error" title="操作失败">
          {errorMessage}
        </Alert>
      ) : null}
    </div>
  );
}
