"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@yanpb/ui";
import { ORG_ROLE_LABELS, type OrgRoleName } from "@yanpb/shared-types";
import type { ActionState } from "@/lib/action-result";
import { transferOwnershipAction } from "@/features/orgs/actions";

const IDLE_STATE: ActionState = { status: "idle" };

export type TransferCandidate = { userId: string; displayName: string; role: OrgRoleName };

/**
 * Owner-only ownership transfer. The target is chosen from the live member
 * directory (emails are not exposed by the auth schema, so no email lookup).
 */
export function TransferOwnershipDialog({
  orgSlug,
  candidates,
}: {
  orgSlug: string;
  candidates: TransferCandidate[];
}) {
  const [open, setOpen] = useState(false);
  const [newOwnerId, setNewOwnerId] = useState("");
  const [state, formAction, pending] = useActionState(transferOwnershipAction, IDLE_STATE);

  useEffect(() => {
    if (state.status === "success") {
      setOpen(false);
      setNewOwnerId("");
      toast.success(state.message ?? "所有权已转移");
    } else if (state.status === "error") {
      toast.error(state.message);
    }
  }, [state]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="destructive" disabled={candidates.length === 0}>
          转移所有权
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>转移机构所有权</DialogTitle>
          <DialogDescription>
            转移后你将变为机构管理员，目标成员成为新的机构所有者。此操作会写入审计日志，且不可自助撤销。
          </DialogDescription>
        </DialogHeader>

        {candidates.length === 0 ? (
          <p className="text-sm text-muted-foreground">暂无可转移的成员，请先邀请成员加入机构。</p>
        ) : (
          <form action={formAction} className="space-y-4">
            <input type="hidden" name="orgSlug" value={orgSlug} />
            <input type="hidden" name="newOwnerId" value={newOwnerId} />
            <div className="space-y-1.5">
              <label className="text-sm font-medium" htmlFor="transfer-owner">
                新的机构所有者
              </label>
              <Select value={newOwnerId} onValueChange={setNewOwnerId}>
                <SelectTrigger id="transfer-owner">
                  <SelectValue placeholder="选择成员" />
                </SelectTrigger>
                <SelectContent>
                  {candidates.map((candidate) => (
                    <SelectItem key={candidate.userId} value={candidate.userId}>
                      {candidate.displayName}（{ORG_ROLE_LABELS[candidate.role]}）
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  取消
                </Button>
              </DialogClose>
              <Button type="submit" variant="destructive" disabled={pending || !newOwnerId}>
                {pending ? "转移中…" : "确认转移所有权"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
