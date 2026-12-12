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
} from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { setOrganizationStatusAction } from "@/features/admin/actions";

export type OrgStatusDialogProps = {
  orgId: string;
  orgName: string;
  currentStatus: "active" | "suspended";
};

/** Confirmation dialog for the platform-admin-only organization suspend/enable action. */
export function OrgStatusDialog({ orgId, orgName, currentStatus }: OrgStatusDialogProps) {
  const [open, setOpen] = useState(false);
  const nextStatus = currentStatus === "active" ? "suspended" : "active";
  const suspending = nextStatus === "suspended";
  const [state, formAction, pending] = useActionState(setOrganizationStatusAction, IDLE_ACTION_STATE);

  useEffect(() => {
    if (state.status === "success" && open) {
      toast.success(state.message ?? "操作成功");
      setOpen(false);
    }
  }, [state, open]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant={suspending ? "outline" : "secondary"}>
          {suspending ? "停用" : "启用"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{suspending ? "确认停用机构" : "确认启用机构"}</DialogTitle>
          <DialogDescription>
            {suspending
              ? `停用后「${orgName}」的成员将无法继续写入业务数据（只读），该操作会被写入平台审计日志。`
              : `启用后「${orgName}」将恢复正常使用。该操作会被写入平台审计日志。`}
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="space-y-3">
          <input type="hidden" name="orgId" value={orgId} />
          <input type="hidden" name="status" value={nextStatus} />
          {state.status === "error" ? <Alert variant="error">{state.message}</Alert> : null}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={pending}>
                取消
              </Button>
            </DialogClose>
            <Button type="submit" variant={suspending ? "destructive" : "default"} disabled={pending}>
              {pending ? "处理中…" : suspending ? "确认停用" : "确认启用"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
