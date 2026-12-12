"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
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
  FormField,
  Input,
  Textarea,
} from "@yanpb/ui";
import type { ActionState } from "@/lib/action-result";
import { createClassAction } from "@/features/classes/actions";

const IDLE_STATE: ActionState = { status: "idle" };

export function CreateClassDialog({ orgSlug, orgId }: { orgSlug: string; orgId: string }) {
  const [open, setOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [state, formAction, pending] = useActionState(createClassAction, IDLE_STATE);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  useEffect(() => {
    if (state.status === "success") {
      setOpen(false);
      setFormKey((current) => current + 1);
      toast.success(state.message ?? "班级已创建");
    } else if (state.status === "error") {
      toast.error(state.message);
    }
  }, [state]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" />
          新建班级
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>新建班级</DialogTitle>
          <DialogDescription>班级是分发训练任务的最小单位，短码在机构内唯一。</DialogDescription>
        </DialogHeader>
        <form key={formKey} action={formAction} className="space-y-4">
          <input type="hidden" name="orgSlug" value={orgSlug} />
          <input type="hidden" name="orgId" value={orgId} />

          <FormField label="班级名称" htmlFor="class-name" required error={fieldErrors?.name}>
            <Input id="class-name" name="name" placeholder="例如：C3 提高班" maxLength={60} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="班级短码"
              htmlFor="class-code"
              required
              error={fieldErrors?.code}
              hint="机构内唯一，如 C3、BFS-2026"
            >
              <Input id="class-code" name="code" placeholder="C3" maxLength={20} />
            </FormField>
            <FormField label="期次（可选）" htmlFor="class-term" error={fieldErrors?.term}>
              <Input id="class-term" name="term" placeholder="2026 秋季" maxLength={40} />
            </FormField>
          </div>
          <FormField
            label="班级描述（可选）"
            htmlFor="class-description"
            error={fieldErrors?.description}
          >
            <Textarea
              id="class-description"
              name="description"
              placeholder="例如：面向 CSP-S 的提高班，每周一次专题训练。"
              maxLength={300}
            />
          </FormField>

          {state.status === "error" ? <Alert variant="error">{state.message}</Alert> : null}

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                取消
              </Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? "创建中…" : "创建班级"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
