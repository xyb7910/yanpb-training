"use client";

import { useActionState } from "react";
import { Alert, Button, FormField, Input, Spinner } from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { resetPasswordAction } from "@/features/auth/actions";

export function ResetPasswordForm() {
  const [state, formAction, isPending] = useActionState(resetPasswordAction, IDLE_ACTION_STATE);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.status === "error" ? (
        <Alert variant="error" title="密码更新失败">
          {state.message}
        </Alert>
      ) : null}

      <FormField
        label="新密码"
        htmlFor="reset-password"
        required
        hint="至少 8 位，需同时包含字母与数字；请勿与旧密码相同。"
        error={fieldErrors?.password}
      >
        <Input
          id="reset-password"
          name="password"
          type="password"
          autoComplete="new-password"
          placeholder="设置新密码"
          required
        />
      </FormField>

      <FormField label="确认新密码" htmlFor="reset-confirm-password" required error={fieldErrors?.confirmPassword}>
        <Input
          id="reset-confirm-password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          placeholder="再次输入新密码"
          required
        />
      </FormField>

      <Button type="submit" className="w-full" disabled={isPending}>
        {isPending ? <Spinner className="text-primary-foreground" label="正在更新…" /> : "更新密码并进入训练中心"}
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        更新后会自动登录并进入训练中心；如遇问题请重新申请重置邮件。
      </p>
    </form>
  );
}
