"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Archive, CheckCircle2, PlayCircle, XCircle } from "lucide-react";
import { toast } from "sonner";
import type { Assignment } from "@yanpb/database-types";
import { Alert, Button } from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { updateAssignmentStatusAction } from "../actions";

/**
 * 任务状态操作：发布 / 结束。
 * 服务端二次校验 isOrgManager，RLS/RPC 最终裁决。
 *
 * 归档：数据库迁移 0205 的列级授权未授予 `status` 更新权限，且 0209 没有
 * `archive_assignment` RPC，因此前端暂不提供归档入口（已上报待 DB 补齐）。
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
  const [state, formAction, isPending] = useActionState(
    updateAssignmentStatusAction,
    IDLE_ACTION_STATE,
  );

  useEffect(() => {
    if (state.status === "success") {
      toast.success(state.message ?? "操作成功");
      router.refresh();
    }
  }, [state, router]);

  if (!canManage) {
    return (
      <p className="text-xs text-muted-foreground">
        你没有管理该任务的权限（仅机构教练及以上可操作）。
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {status === "draft" ? (
          <form action={formAction}>
            <input type="hidden" name="assignment_id" value={assignmentId} />
            <input type="hidden" name="intent" value="publish" />
            <Button type="submit" size="sm" disabled={isPending}>
              <PlayCircle className="size-4" />
              {isPending ? "发布中…" : "发布任务"}
            </Button>
          </form>
        ) : null}
        {status === "published" ? (
          <form action={formAction}>
            <input type="hidden" name="assignment_id" value={assignmentId} />
            <input type="hidden" name="intent" value="close" />
            <Button type="submit" size="sm" variant="outline" disabled={isPending}>
              <XCircle className="size-4" />
              {isPending ? "处理中…" : "结束任务"}
            </Button>
          </form>
        ) : null}
        {status === "archived" ? (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <CheckCircle2 className="size-3.5" />
            已归档，不可再变更状态
          </span>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled
            title="归档需要数据库 archive_assignment RPC，当前迁移尚未提供"
          >
            <Archive className="size-4" />
            归档（暂不可用）
          </Button>
        )}
      </div>
      {status === "closed" ? (
        <p className="text-xs text-muted-foreground">
          任务已结束：学生不能再提交，已提交记录仍可在审核队列处理。
        </p>
      ) : null}
      {state.status === "error" ? (
        <Alert variant="error" title="操作失败">
          {state.message}
        </Alert>
      ) : null}
    </div>
  );
}
