"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Alert, Button, FormField, Input, Spinner } from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { loginAction } from "@/features/auth/actions";

export function LoginForm({ nextPath }: { nextPath: string }) {
  const [state, formAction, isPending] = useActionState(loginAction, IDLE_ACTION_STATE);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="next" value={nextPath} />

      {state.status === "error" ? (
        <Alert variant="error" title="登录失败">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" ? <Alert variant="success">{state.message}</Alert> : null}

      <FormField label="邮箱" htmlFor="login-email" required error={fieldErrors?.email}>
        <Input
          id="login-email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          required
        />
      </FormField>

      <FormField label="密码" htmlFor="login-password" required error={fieldErrors?.password}>
        <Input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="请输入密码"
          required
        />
      </FormField>

      {fieldErrors?.next ? <p className="text-xs text-destructive">{fieldErrors.next[0]}</p> : null}

      <div className="flex items-center justify-between text-xs">
        <Link href="/forgot-password" className="text-primary hover:underline">
          忘记密码？
        </Link>
        <Link href="/register" className="text-muted-foreground transition-colors hover:text-foreground">
          没有账号？注册
        </Link>
      </div>

      <Button type="submit" className="w-full" disabled={isPending}>
        {isPending ? <Spinner className="text-primary-foreground" label="正在登录…" /> : "登录"}
      </Button>
    </form>
  );
}
