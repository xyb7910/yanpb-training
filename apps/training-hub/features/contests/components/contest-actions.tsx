"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Lock, PlayCircle, Unlock } from "lucide-react";
import { toast } from "sonner";
import type { Assignment } from "@yanpb/database-types";
import { Alert, Button } from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { formatDateTime } from "@/lib/format";
import { confirmContestScoreAction, freezeContestAction, publishContestAction } from "../actions";

/**
 * 比赛工作台操作区：确认成绩 / 冻结榜单 / 解冻榜单 / 手动发布（草稿抢救）。
 * 前端按 isOrgManager 隐藏入口，服务端二次校验角色，RLS/RPC 最终裁决。
 */
export function ContestWorkbenchActions({
  assignmentId,
  status,
  canManage,
  scoreConfirmedAt,
  lastFreezeAt,
}: {
  assignmentId: string;
  status: Assignment["status"];
  canManage: boolean;
  scoreConfirmedAt: string | null;
  lastFreezeAt: string | null;
}) {
  const router = useRouter();
  const [confirmState, confirmAction, confirmPending] = useActionState(confirmContestScoreAction, IDLE_ACTION_STATE);
  const [freezeState, freezeAction, freezePending] = useActionState(freezeContestAction, IDLE_ACTION_STATE);
  const [publishState, publishAction, publishPending] = useActionState(publishContestAction, IDLE_ACTION_STATE);

  useEffect(() => {
    if (confirmState.status === "success") {
      toast.success(confirmState.message ?? "成绩已确认");
      router.refresh();
    }
  }, [confirmState, router]);

  useEffect(() => {
    if (freezeState.status === "success") {
      toast.success(freezeState.message ?? "榜单状态已更新");
      router.refresh();
    }
  }, [freezeState, router]);

  useEffect(() => {
    if (publishState.status === "success") {
      toast.success(publishState.message ?? "比赛已发布");
      router.refresh();
    }
  }, [publishState, router]);

  if (!canManage) {
    return <p className="text-xs text-muted-foreground">你没有管理该比赛的权限（仅机构教练及以上可操作）。</p>;
  }

  const errors = [confirmState, freezeState, publishState].filter(
    (state): state is { status: "error"; message: string } => state.status === "error",
  );
  const pending = confirmPending || freezePending || publishPending;

  return (
    <div className="space-y-3">
      {status === "draft" ? (
        <Alert variant="warning" title="比赛尚未发布">
          发布后学生端才可见、倒计时开始。若创建后自动发布失败，可在此手动发布。
        </Alert>
      ) : null}

      {scoreConfirmedAt ? (
        <Alert variant="success" title="成绩已确认">
          确认时间：{formatDateTime(scoreConfirmedAt)}。最终榜单已生效，确认按钮已禁用。
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {status === "draft" ? (
          <form action={publishAction}>
            <input type="hidden" name="assignment_id" value={assignmentId} />
            <Button type="submit" size="sm" disabled={pending}>
              <PlayCircle className="size-4" />
              {publishPending ? "发布中…" : "发布比赛"}
            </Button>
          </form>
        ) : null}

        <form action={confirmAction}>
          <input type="hidden" name="assignment_id" value={assignmentId} />
          <Button
            type="submit"
            size="sm"
            variant="success"
            disabled={pending || Boolean(scoreConfirmedAt)}
            title={scoreConfirmedAt ? "成绩已确认，不能重复确认" : undefined}
          >
            <CheckCircle2 className="size-4" />
            {confirmPending ? "确认中…" : scoreConfirmedAt ? "成绩已确认" : "确认成绩"}
          </Button>
        </form>

        <form action={freezeAction}>
          <input type="hidden" name="assignment_id" value={assignmentId} />
          <input type="hidden" name="frozen" value="true" />
          <Button
            type="submit"
            size="sm"
            variant="outline"
            disabled={pending || Boolean(scoreConfirmedAt)}
            title={scoreConfirmedAt ? "成绩已确认，不能冻结/解冻榜单" : undefined}
          >
            <Lock className="size-4" />
            {freezePending ? "处理中…" : "冻结榜单"}
          </Button>
        </form>

        <form action={freezeAction}>
          <input type="hidden" name="assignment_id" value={assignmentId} />
          <input type="hidden" name="frozen" value="false" />
          <Button
            type="submit"
            size="sm"
            variant="outline"
            disabled={pending || Boolean(scoreConfirmedAt)}
            title={scoreConfirmedAt ? "成绩已确认，不能冻结/解冻榜单" : undefined}
          >
            <Unlock className="size-4" />
            解冻榜单
          </Button>
        </form>

        {lastFreezeAt ? (
          <span className="text-xs text-muted-foreground">最近一次榜单冻结操作：{formatDateTime(lastFreezeAt)}</span>
        ) : null}
      </div>

      {errors.map((error) => (
        <Alert key={error.message} variant="error" title="操作失败">
          {error.message}
        </Alert>
      ))}
    </div>
  );
}
