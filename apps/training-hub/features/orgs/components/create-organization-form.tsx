"use client";

import { useActionState, useState } from "react";
import { Alert, Button, FormField, Input, Textarea } from "@yanpb/ui";
import type { ActionState } from "@/lib/action-result";
import { createOrganizationAction } from "@/features/orgs/actions";

const IDLE_STATE: ActionState = { status: "idle" };

export function CreateOrganizationForm() {
  const [state, formAction, pending] = useActionState(createOrganizationAction, IDLE_STATE);
  const [slug, setSlug] = useState("");
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;
  const preview = slug.trim() ? `/org/${slug.trim()}` : "/org/你的机构标识";

  return (
    <form action={formAction} className="space-y-4">
      <FormField label="机构名称" htmlFor="org-name" required error={fieldErrors?.name}>
        <Input
          id="org-name"
          name="name"
          placeholder="例如：燕北信息学训练营"
          maxLength={80}
          autoComplete="off"
        />
      </FormField>

      <FormField
        label="机构标识（URL）"
        htmlFor="org-slug"
        required
        error={fieldErrors?.slug}
        hint="3–40 位小写字母、数字或中划线，创建后不可修改（用于成员访问地址）"
      >
        <div className="flex items-center gap-2">
          <span className="shrink-0 rounded-md border border-border bg-muted px-2 py-1.5 text-xs text-muted-foreground">
            /org/
          </span>
          <Input
            id="org-slug"
            name="slug"
            value={slug}
            onChange={(event) => setSlug(event.target.value.toLowerCase())}
            placeholder="yanbei-oi"
            maxLength={40}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          访问地址预览：
          <code className="ml-1 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
            {preview}
          </code>
        </p>
      </FormField>

      <FormField
        label="机构描述（可选）"
        htmlFor="org-description"
        error={fieldErrors?.description}
        hint="简单介绍训练方向、面向学段等，成员在机构概览中可见。"
      >
        <Textarea
          id="org-description"
          name="description"
          placeholder="例如：专注 CSP-J/S 与 NOIP 的信息学竞赛训练，提供分层题单与模拟赛。"
          maxLength={500}
        />
      </FormField>

      {state.status === "error" ? <Alert variant="error">{state.message}</Alert> : null}

      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "正在创建…" : "创建机构"}
      </Button>
    </form>
  );
}
