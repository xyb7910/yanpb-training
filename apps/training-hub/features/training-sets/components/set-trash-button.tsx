"use client";

import { useActionState, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import {
  Alert,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { changeSetStatus } from "../actions";
import type { TrainingSetListParams } from "../lib/types";

type Props = { id: string; title: string; params?: TrainingSetListParams };

export function SetTrashButton({ id, title, params }: Props) {
  const [open, setOpen] = useState(false);
  const [state, submit, pending] = useActionState(changeSetStatus, IDLE_ACTION_STATE);
  const restore = Boolean(params?.trash);
  const label = restore ? "恢复" : "删除";
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!pending) setOpen(value);
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label={label + "题单：" + title}
          className={
            restore
              ? "text-primary"
              : "text-destructive hover:bg-destructive/10 hover:text-destructive"
          }
        >
          {restore ? <RotateCcw /> : <Trash2 />}
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>{label}题单？</DialogTitle>
        <DialogDescription className="break-words leading-6">
          <strong className="text-foreground">《{title}》</strong>
          {restore
            ? "将回到题单列表，保留原来的版本和可见性。"
            : "将移入回收站，可随时恢复。已有训练任务、模拟赛和学生提交记录不受影响。"}
        </DialogDescription>
        <form action={submit} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="intent" value={restore ? "restore" : "archive"} />
          <input type="hidden" name="page" value={params?.page ?? 1} />
          <input type="hidden" name="q" value={params?.q ?? ""} />
          <input type="hidden" name="visibility" value={params?.visibility ?? ""} />
          {state.status === "error" && <Alert variant="error">{state.message}</Alert>}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={pending}>
                取消
              </Button>
            </DialogClose>
            <Button type="submit" disabled={pending} variant={restore ? "default" : "destructive"}>
              {pending ? "处理中…" : restore ? "确认恢复" : "移入回收站"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
