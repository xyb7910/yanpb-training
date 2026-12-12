"use client";

import { useActionState, useEffect, useId } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, FormField, Input, Textarea } from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { updateProfileAction } from "../actions";

export type ProfileFormDefaults = {
  displayName: string;
  realName: string;
  bio: string;
  timezone: string;
  avatarUrl: string;
};

/** 个人资料表单（客户端组件）：只更新当前登录用户本人的 `profiles` 行（RLS 兜底）。 */
export function ProfileForm({ defaults }: { defaults: ProfileFormDefaults }) {
  const [state, formAction, pending] = useActionState(updateProfileAction, IDLE_ACTION_STATE);
  const router = useRouter();
  const fieldId = useId();

  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [state, router]);

  const fieldError = (key: string) => (state.status === "error" ? state.fieldErrors?.[key] : undefined);

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label="昵称"
          htmlFor={`${fieldId}-displayName`}
          required
          error={fieldError("displayName")}
          hint="2–40 个字符，教练和同学看到的名称"
        >
          <Input
            id={`${fieldId}-displayName`}
            name="displayName"
            defaultValue={defaults.displayName}
            maxLength={40}
            required
          />
        </FormField>

        <FormField label="真实姓名" htmlFor={`${fieldId}-realName`} error={fieldError("realName")} hint="可选，仅机构内可见">
          <Input id={`${fieldId}-realName`} name="realName" defaultValue={defaults.realName} maxLength={40} />
        </FormField>

        <FormField
          label="时区"
          htmlFor={`${fieldId}-timezone`}
          error={fieldError("timezone")}
          hint="IANA 时区标识，默认 Asia/Shanghai"
        >
          <Input id={`${fieldId}-timezone`} name="timezone" defaultValue={defaults.timezone} placeholder="Asia/Shanghai" />
        </FormField>

        <FormField
          label="头像链接"
          htmlFor={`${fieldId}-avatarUrl`}
          error={fieldError("avatarUrl")}
          hint="暂不支持上传，可先填写图片 URL；后续版本提供上传功能"
        >
          <Input
            id={`${fieldId}-avatarUrl`}
            name="avatarUrl"
            type="url"
            defaultValue={defaults.avatarUrl}
            placeholder="https://example.com/avatar.png"
            autoComplete="off"
          />
        </FormField>
      </div>

      <FormField label="个人简介" htmlFor={`${fieldId}-bio`} error={fieldError("bio")} hint="最多 300 个字符">
        <Textarea id={`${fieldId}-bio`} name="bio" defaultValue={defaults.bio} maxLength={300} rows={4} />
      </FormField>

      {state.status === "error" ? (
        <Alert variant="error" title="保存失败">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" ? <Alert variant="success">{state.message ?? "已保存。"}</Alert> : null}

      <div className="flex items-center gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "保存中…" : "保存资料"}
        </Button>
        <span className="text-xs text-muted-foreground">邮箱与账号由平台账号系统管理，暂不支持在页面修改。</span>
      </div>
    </form>
  );
}
