"use client";

import { useActionState } from "react";
import { CopyPlus } from "lucide-react";
import { Alert, Button, Spinner } from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { copyPublicSetAction } from "@/features/marketplace/actions";

/**
 * 复制公开题单到我的机构。
 * 成功的写入由数据库 RPC copy_public_training_set 完成（生成独立副本 + copies 记录），
 * 成功后跳转教练端题单列表。
 */
export function CopyPublicationForm({
  publicationId,
  targetLabel,
  multipleOrgs = false,
}: {
  publicationId: string;
  targetLabel: string;
  multipleOrgs?: boolean;
}) {
  const [state, formAction, isPending] = useActionState(copyPublicSetAction, IDLE_ACTION_STATE);

  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="publicationId" value={publicationId} />
      <Button type="submit" disabled={isPending}>
        {isPending ? (
          <Spinner label="正在复制…" />
        ) : (
          <>
            <CopyPlus className="size-4" aria-hidden />
            复制到{targetLabel}
          </>
        )}
      </Button>
      <p className="text-xs text-muted-foreground">
        复制后会生成你机构的独立题单（草稿版本），并保留来源题单与许可信息。
        {multipleOrgs ? "你属于多个可管理机构，副本会进入你最近加入的可管理角色机构。" : null}
      </p>
      {state.status === "error" ? (
        <Alert variant="error" title="复制失败">
          {state.message}
        </Alert>
      ) : null}
    </form>
  );
}
