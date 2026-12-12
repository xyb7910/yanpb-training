"use client";
import { submitDraft } from "@/lib/submit-form";

import Link from "next/link";
import { useActionState } from "react";
import { VISIBILITIES, VISIBILITY_DESCRIPTIONS, VISIBILITY_LABELS } from "@yanpb/shared-types";
import { Alert, Button, FormField, Input, Textarea } from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { createTrainingSetAction } from "../actions";

const selectClassName =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Create a training set: inserts the set and its initial draft version (version_no = 1). */
export function TrainingSetForm({ orgId }: { orgId: string }) {
  const [state, formAction, pending] = useActionState(createTrainingSetAction, IDLE_ACTION_STATE);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  return (
    <form action={formAction} onSubmit={submitDraft(formAction)} className="space-y-5">
      <input type="hidden" name="orgId" value={orgId} />
      {state.status === "error" ? (
        <Alert variant="error" title="创建失败">
          {state.message}
        </Alert>
      ) : null}

      <FormField
        label="题单标题"
        htmlFor="title"
        required
        error={fieldErrors?.title}
        hint="例如：BFS 专项训练 · 20 题"
      >
        <Input
          id="title"
          name="title"
          maxLength={120}
          required
          placeholder="BFS 专项训练 · 20 题"
        />
      </FormField>

      <FormField
        label="题单描述"
        htmlFor="description"
        error={fieldErrors?.description}
        hint="用途、适用班级、预计时长等（最多 2000 字）。"
      >
        <Textarea
          id="description"
          name="description"
          rows={4}
          maxLength={2000}
          placeholder="可选"
        />
      </FormField>

      <FormField
        label="可见性"
        htmlFor="visibility"
        error={fieldErrors?.visibility}
        hint="选择「公开市场」后，发布版本并提交上架审核，才可被其他机构浏览复制。"
      >
        <select
          id="visibility"
          name="visibility"
          className={selectClassName}
          defaultValue="private"
        >
          {VISIBILITIES.map((visibility) => (
            <option key={visibility} value={visibility}>
              {VISIBILITY_LABELS[visibility]} — {VISIBILITY_DESCRIPTIONS[visibility]}
            </option>
          ))}
        </select>
      </FormField>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "创建中…" : "创建题单并进入编辑器"}
        </Button>
        <Button type="button" variant="outline" asChild>
          <Link href="/coach/training-sets">取消</Link>
        </Button>
      </div>
    </form>
  );
}
