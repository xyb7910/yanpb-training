"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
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
} from "@yanpb/ui";
import type { ActionState } from "@/lib/action-result";

const IDLE_STATE: ActionState = { status: "idle" };

/**
 * Confirmation dialog for destructive / sensitive Server Actions.
 * The action is passed from a Server Component; success closes the dialog and
 * shows a toast, failure keeps it open with an inline Chinese message.
 */
export function ActionDialog({
  trigger,
  title,
  description,
  confirmLabel,
  confirmVariant = "destructive",
  action,
  hiddenFields = {},
  children,
  successMessage = "操作已完成",
}: {
  trigger: ReactNode;
  title: string;
  description: string;
  confirmLabel: string;
  confirmVariant?: "default" | "secondary" | "outline" | "ghost" | "destructive" | "success";
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  hiddenFields?: Record<string, string>;
  children?: ReactNode;
  successMessage?: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(action, IDLE_STATE);

  useEffect(() => {
    if (state.status === "success") {
      setOpen(false);
      toast.success(state.message ?? successMessage);
    } else if (state.status === "error") {
      toast.error(state.message);
    }
  }, [state, successMessage]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          {Object.entries(hiddenFields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          {children}
          {state.status === "error" ? (
            <p className="text-sm text-destructive" role="alert">
              {state.message}
            </p>
          ) : null}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                取消
              </Button>
            </DialogClose>
            <Button type="submit" variant={confirmVariant} disabled={pending}>
              {pending ? "处理中…" : confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
