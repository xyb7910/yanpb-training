"use client";

import { useActionState } from "react";
import { LICENSES, LICENSE_LABELS } from "@yanpb/shared-types";
import { Alert, Button, FormField, Input, Textarea } from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { publishToMarketplaceAction } from "../../actions";

const selectClassName =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Right-column "上架市场" form: submits a `pending_review` publication for a
 * published version of a public training set.
 */
export function PublicationForm({
  setId,
  setTitle,
  visibility,
  publishedVersions,
  activePublicationStatusLabel,
}: {
  setId: string;
  setTitle: string;
  visibility: string;
  publishedVersions: Array<{ id: string; versionNo: number }>;
  activePublicationStatusLabel: string | null;
}) {
  const [state, formAction, pending] = useActionState(
    publishToMarketplaceAction,
    IDLE_ACTION_STATE,
  );
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  if (visibility !== "public") {
    return (
      <Alert variant="warning" title="未开启公开可见性">
        请先在「题单属性」中把可见性改为「公开市场」，发布版本后再提交上架审核。
      </Alert>
    );
  }

  if (activePublicationStatusLabel) {
    return (
      <Alert variant="info" title="已有上架记录">
        当前题单已有一条「{activePublicationStatusLabel}」的上架记录，无需重复提交。
      </Alert>
    );
  }

  if (publishedVersions.length === 0) {
    return <Alert variant="info">还没有已发布的版本。发布一个版本后才能提交上架审核。</Alert>;
  }

  const latestVersion = publishedVersions[0];

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="setId" value={setId} />

      {state.status === "error" ? <Alert variant="error">{state.message}</Alert> : null}
      {state.status === "success" ? <Alert variant="success">{state.message}</Alert> : null}

      <FormField label="上架版本" htmlFor="publication-version">
        <select
          id="publication-version"
          name="versionId"
          className={selectClassName}
          defaultValue={latestVersion?.id ?? ""}
        >
          {publishedVersions.map((version) => (
            <option key={version.id} value={version.id}>
              v{version.versionNo}（已发布）
            </option>
          ))}
        </select>
      </FormField>

      <FormField label="市场标题" htmlFor="publication-title" error={fieldErrors?.title}>
        <Input
          id="publication-title"
          name="title"
          defaultValue={setTitle}
          maxLength={120}
          required
        />
      </FormField>

      <FormField label="市场简介" htmlFor="publication-summary" error={fieldErrors?.summary}>
        <Textarea
          id="publication-summary"
          name="summary"
          rows={3}
          maxLength={500}
          placeholder="面向谁、覆盖哪些知识点"
        />
      </FormField>

      <FormField label="分类" htmlFor="publication-category" error={fieldErrors?.category}>
        <Input
          id="publication-category"
          name="category"
          maxLength={40}
          placeholder="入门 / 算法专题 / 竞赛冲刺"
        />
      </FormField>

      <FormField label="许可声明" htmlFor="publication-license" error={fieldErrors?.license}>
        <select
          id="publication-license"
          name="license"
          className={selectClassName}
          defaultValue="cc-by-nc-sa-4.0"
        >
          {LICENSES.map((license) => (
            <option key={license} value={license}>
              {LICENSE_LABELS[license]}
            </option>
          ))}
        </select>
      </FormField>

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "提交中…" : "提交上架审核"}
      </Button>
    </form>
  );
}
