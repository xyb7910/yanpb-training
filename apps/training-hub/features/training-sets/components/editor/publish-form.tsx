"use client";

import { useActionState } from "react";
import { Alert, Button, FormField, Textarea } from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { publishVersionAction } from "../../actions";

/** Right-column "发布版本" form; calls `rpc publish_training_set_version` server-side. */
export function PublishVersionForm({
  setId,
  hasDraft,
  draftVersionNo,
}: {
  setId: string;
  hasDraft: boolean;
  draftVersionNo: number | null;
}) {
  const [state, formAction, pending] = useActionState(publishVersionAction, IDLE_ACTION_STATE);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="setId" value={setId} />

      {state.status === "error" ? <Alert variant="error">{state.message}</Alert> : null}
      {state.status === "success" ? <Alert variant="success">{state.message}</Alert> : null}

      {hasDraft ? (
        <>
          <FormField
            label="版本说明"
            htmlFor="publish-note"
            error={fieldErrors?.note}
            hint={`将发布当前草稿${draftVersionNo ? `（v${draftVersionNo}）` : ""}；发布后该版本不可修改。`}
          >
            <Textarea
              id="publish-note"
              name="note"
              rows={2}
              maxLength={500}
              placeholder="如：2026 秋季 BFS 专项"
            />
          </FormField>
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? "发布中…" : "发布版本"}
          </Button>
        </>
      ) : (
        <Alert variant="info">当前没有草稿版本。已发布版本只读，如需修改请先创建新草稿。</Alert>
      )}
    </form>
  );
}
