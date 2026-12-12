"use client";

import { useActionState } from "react";
import { Button, Input, Label } from "@yanpb/ui";
import { redeemInvite } from "@/features/auth/actions";
import { IDLE_ACTION_STATE } from "@/lib/action-result";

export function JoinTeam({ first }: { first: boolean }) {
  const [state, submit, pending] = useActionState(redeemInvite, IDLE_ACTION_STATE);
  return (
    <details
      open={first || state.status !== "idle"}
      id="join"
      className="rounded-lg border bg-card p-4"
    >
      <summary className="cursor-pointer font-medium text-primary">
        使用邀请码加入机构或班级
      </summary>
      <form action={submit} className="mt-4 flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <Label htmlFor="invite">教练提供的邀请码</Label>
          <Input
            name="code"
            id="invite"
            autoCapitalize="none"
            autoComplete="off"
            required
            maxLength={64}
          />
        </div>
        <Button disabled={pending}>{pending ? "正在加入…" : "确认加入"}</Button>
      </form>
      <div role="status" className={state.status === "error" ? "text-destructive" : "text-success"}>
        {state.status !== "idle" && <p className="mt-3 text-sm">{state.message}</p>}
      </div>
    </details>
  );
}
