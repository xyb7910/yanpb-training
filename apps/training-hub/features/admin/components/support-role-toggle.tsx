"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Alert,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Label,
  Textarea,
} from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { setSupportRoleAction } from "@/features/admin/actions";

export type SupportRoleToggleProps = {
  userId: string;
  displayName: string;
  hasSupport: boolean;
};

/** Platform-admin-only control to grant or revoke the read-only `support` role. */
export function SupportRoleToggle({ userId, displayName, hasSupport }: SupportRoleToggleProps) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(setSupportRoleAction, IDLE_ACTION_STATE);
  const intent = hasSupport ? "revoke" : "grant";

  useEffect(() => {
    if (state.status === "success") {
      toast.success(state.message ?? "操作成功");
      setOpen(false);
    }
  }, [state]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant={hasSupport ? "outline" : "secondary"}>
          {hasSupport ? "撤销 support" : "授予 support"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{hasSupport ? "撤销平台支持角色" : "授予平台支持角色"}</DialogTitle>
          <DialogDescription>
            {hasSupport
              ? `撤销后「${displayName}」将无法访问平台管理后台的只读页面。该操作会写入审计日志。`
              : `授予后「${displayName}」可以只读访问平台管理后台（机构、用户、市场审核、报表、审计日志），但不能执行任何写操作。该操作会写入审计日志。`}
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="space-y-3">
          <input type="hidden" name="userId" value={userId} />
          <input type="hidden" name="intent" value={intent} />
          {intent === "grant" ? (
            <div className="space-y-1.5">
              <Label htmlFor={`support-note-${userId}`}>授权说明（可选）</Label>
              <Textarea
                id={`support-note-${userId}`}
                name="note"
                maxLength={200}
                placeholder="例如：协助处理工单，2026 年 1 月起"
              />
            </div>
          ) : null}
          {state.status === "error" ? <Alert variant="error">{state.message}</Alert> : null}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={pending}>
                取消
              </Button>
            </DialogClose>
            <Button type="submit" variant={hasSupport ? "destructive" : "default"} disabled={pending}>
              {pending ? "处理中…" : hasSupport ? "确认撤销" : "确认授予"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
