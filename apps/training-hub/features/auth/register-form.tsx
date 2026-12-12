"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Alert, Button, FormField, Input, Spinner } from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { registerAction } from "@/features/auth/actions";

export function RegisterForm({ nextPath }: { nextPath: string }) {
  const [state, formAction, isPending] = useActionState(registerAction, IDLE_ACTION_STATE);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  if (state.status === "error" && fieldErrors?.createdAccount)
    return (
      <div className="space-y-3">
        <Alert variant="warning" title="账号已创建">
          {state.message}
        </Alert>
        <Button asChild>
          <Link href="/student/home#join">重新输入邀请码</Link>
        </Button>
      </div>
    );
  if (state.status === "success")
    return (
      <div className="space-y-4">
        <Alert variant="success" title="请验证邮箱">
          {state.message}
        </Alert>
        <Button asChild className="w-full">
          <Link href={`/login?next=${encodeURIComponent(nextPath)}`}>验证后登录</Link>
        </Button>
      </div>
    );
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="next" value={nextPath} />
      {state.status === "error" ? (
        <Alert variant="error" title="请检查注册信息">
          {state.message}
        </Alert>
      ) : null}
      <FormField
        label="昵称"
        htmlFor="register-display-name"
        required
        hint="用于教练与同学识别，2–40 个字符，注册后可在个人资料中修改。"
        error={fieldErrors?.displayName}
      >
        <Input
          id="register-display-name"
          name="displayName"
          autoComplete="nickname"
          placeholder="例如：陈同学"
          maxLength={40}
          required
        />
      </FormField>

      <FormField label="邮箱" htmlFor="register-email" required error={fieldErrors?.email}>
        <Input
          id="register-email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          required
        />
      </FormField>

      <FormField
        label="密码"
        htmlFor="register-password"
        required
        hint="至少 8 位，需同时包含字母与数字。"
        error={fieldErrors?.password}
      >
        <Input
          id="register-password"
          name="password"
          type="password"
          autoComplete="new-password"
          placeholder="设置登录密码"
          required
        />
      </FormField>

      <FormField
        label="确认密码"
        htmlFor="register-confirm-password"
        required
        error={fieldErrors?.confirmPassword}
      >
        <Input
          id="register-confirm-password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          placeholder="再次输入密码"
          required
        />
      </FormField>

      <FormField
        label="邀请码（可选）"
        htmlFor="register-invite-code"
        hint="由机构教练或管理员提供。留空则先注册账号，之后仍可在训练中心兑换。"
        error={fieldErrors?.inviteCode}
      >
        <Input
          id="register-invite-code"
          name="inviteCode"
          autoComplete="off"
          placeholder="填写邀请码可自动加入机构"
          maxLength={64}
        />
      </FormField>

      <p className="text-xs text-muted-foreground">
        注册即表示你同意平台的使用约定。平台只记录训练所需的最少信息，不收集与训练无关的个人数据。
      </p>

      <Button type="submit" className="w-full" disabled={isPending}>
        {isPending ? <Spinner className="text-primary-foreground" label="正在注册…" /> : "创建账号"}
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        已有账号？
        <Link
          href={`/login?next=${encodeURIComponent(nextPath)}`}
          className="ml-1 text-primary hover:underline"
        >
          直接登录
        </Link>
      </p>
    </form>
  );
}
