"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { markNotificationReadAction } from "../actions";

export function MarkNotificationReadButton({ notificationId }: { notificationId: string }) {
  const [state, formAction, pending] = useActionState(markNotificationReadAction, IDLE_ACTION_STATE);
  const router = useRouter();

  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [state, router]);

  return (
    <form action={formAction} className="flex flex-col items-start gap-1">
      <input type="hidden" name="notificationId" value={notificationId} />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "处理中…" : "标记已读"}
      </Button>
      {state.status === "error" ? <p className="text-xs text-destructive">{state.message}</p> : null}
    </form>
  );
}
