"use client";

import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { useActionState, useState } from "react";
import { Alert, Button, FormField, Input, Spinner } from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { loginAction } from "@/features/auth/actions";

export function LoginForm({ nextPath }: { nextPath: string }) {
  const [state, formAction, isPending] = useActionState(loginAction, IDLE_ACTION_STATE);
  const [visible, setVisible] = useState(false);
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
          className="h-11"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          required
        />
      </FormField>

      <FormField label="密码" htmlFor="login-password" required error={fieldErrors?.password}>
        <div className="relative">
          <Input
            className="h-11 pr-12"
            id="login-password"
            name="password"
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            placeholder="请输入密码"
            required
          />
          <Button
            className="absolute inset-y-0 right-0 size-11"
            variant="ghost"
            type="button"
            aria-label={visible ? "隐藏密码" : "显示密码"}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <EyeOff /> : <Eye />}
          </Button>
        </div>
      </FormField>

      {fieldErrors?.next ? <p className="text-xs text-destructive">{fieldErrors.next[0]}</p> : null}

      <div className="flex items-center justify-between text-xs">
        <Link href="/forgot-password" className="text-primary hover:underline">
          忘记密码？
        </Link>
        <Link
          href={`/register?next=${encodeURIComponent(nextPath)}`}
          className="text-muted-foreground transition-colors hover:text-foreground"
        >
          没有账号？注册
        </Link>
      </div>

      <Button type="submit" className="h-11 w-full" disabled={isPending}>
        {isPending ? <Spinner className="text-primary-foreground" label="正在登录…" /> : "登录"}
      </Button>
    </form>
  );
}
