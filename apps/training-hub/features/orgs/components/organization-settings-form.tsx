"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Alert, Button, FormField, Input, Textarea } from "@yanpb/ui";
import type { ActionState } from "@/lib/action-result";
import { updateOrganizationAction } from "@/features/orgs/actions";

const IDLE_STATE: ActionState = { status: "idle" };

export function OrganizationSettingsForm({
  orgSlug,
  defaultName,
  defaultDescription,
  defaultLogoUrl,
}: {
  orgSlug: string;
  defaultName: string;
  defaultDescription: string | null;
  defaultLogoUrl: string | null;
}) {
  const [state, formAction, pending] = useActionState(updateOrganizationAction, IDLE_STATE);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  useEffect(() => {
    if (state.status === "success") toast.success(state.message ?? "机构资料已更新");
  }, [state]);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="orgSlug" value={orgSlug} />

      <FormField label="机构名称" htmlFor="settings-name" required error={fieldErrors?.name}>
        <Input id="settings-name" name="name" defaultValue={defaultName} maxLength={80} />
      </FormField>

      <FormField
        label="机构 Logo 链接（可选）"
        htmlFor="settings-logo"
        error={fieldErrors?.logoUrl}
        hint="填入可公开访问的 https 图片地址；留空则不显示 Logo。"
      >
        <Input
          id="settings-logo"
          name="logoUrl"
          type="url"
          defaultValue={defaultLogoUrl ?? ""}
          placeholder="https://example.com/logo.png"
          maxLength={500}
        />
      </FormField>

      <FormField label="机构描述" htmlFor="settings-description" error={fieldErrors?.description}>
        <Textarea
          id="settings-description"
          name="description"
          defaultValue={defaultDescription ?? ""}
          maxLength={500}
          placeholder="介绍机构的训练方向与目标。"
        />
      </FormField>

      {state.status === "error" ? <Alert variant="error">{state.message}</Alert> : null}

      <Button type="submit" disabled={pending}>
        {pending ? "保存中…" : "保存资料"}
      </Button>
    </form>
  );
}
