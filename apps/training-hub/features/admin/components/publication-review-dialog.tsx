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
import { reviewPublicationAction } from "@/features/admin/actions";

export type PublicationReviewDialogProps = {
  publicationId: string;
  title: string;
};

/** Review dialog for one pending publication: approve, or reject with a mandatory note. */
export function PublicationReviewDialog({ publicationId, title }: PublicationReviewDialogProps) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(reviewPublicationAction, IDLE_ACTION_STATE);

  useEffect(() => {
    if (state.status === "success") {
      toast.success(state.message ?? "审核已提交");
      setOpen(false);
    }
  }, [state]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">审核</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>审核上架申请</DialogTitle>
          <DialogDescription>
            题单「{title}」通过后将出现在公开市场；驳回时请说明原因，作者可修改后重新提交。
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="space-y-4">
          <input type="hidden" name="publicationId" value={publicationId} />

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">审核结论</legend>
            <div className="flex flex-col gap-2 text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" name="decision" value="approved" defaultChecked className="accent-primary" />
                通过并上架
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="decision" value="rejected" className="accent-primary" />
                驳回（必须填写原因）
              </label>
            </div>
          </fieldset>

          <div className="space-y-1.5">
            <Label htmlFor={`review-note-${publicationId}`}>审核备注</Label>
            <Textarea
              id={`review-note-${publicationId}`}
              name="note"
              maxLength={500}
              placeholder="例如：题面摘要不完整 / 许可未填写 / 内容符合上架要求"
            />
            <p className="text-xs text-muted-foreground">最多 500 个字符，会展示在审核记录中。</p>
          </div>

          {state.status === "error" ? <Alert variant="error">{state.message}</Alert> : null}

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={pending}>
                取消
              </Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? "提交中…" : "提交审核"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
