"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Alert, Button, FormField, Input, Spinner } from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { forgotPasswordAction } from "@/features/auth/actions";

export function ForgotPasswordForm() {
  const [state, formAction, isPending] = useActionState(forgotPasswordAction, IDLE_ACTION_STATE);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.status === "error" ? (
        <Alert variant="error" title="发送失败">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" ? (
        <Alert variant="success" title="邮件已处理">
          {state.message}
        </Alert>
      ) : null}

      <FormField label="注册邮箱" htmlFor="forgot-email" required error={fieldErrors?.email}>
        <Input
          id="forgot-email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          required
        />
      </FormField>

      <Button type="submit" className="w-full" disabled={isPending}>
        {isPending ? <Spinner className="text-primary-foreground" label="正在发送…" /> : "发送重置邮件"}
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        想起来了？
        <Link href="/login" className="ml-1 text-primary hover:underline">
          返回登录
        </Link>
      </p>
    </form>
  );
}
