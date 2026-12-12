"use client";

import { useActionState } from "react";
import type { TrainingSet } from "@yanpb/database-types";
import { VISIBILITIES, VISIBILITY_LABELS } from "@yanpb/shared-types";
import { Alert, Button, FormField, Input, Textarea } from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { updateTrainingSetAction } from "../../actions";

const selectClassName =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Right-column "题单属性" form; saving also refreshes the current draft snapshot. */
export function TrainingSetMetaForm({ set }: { set: TrainingSet }) {
  const [state, formAction, pending] = useActionState(updateTrainingSetAction, IDLE_ACTION_STATE);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="setId" value={set.id} />

      {state.status === "error" ? <Alert variant="error">{state.message}</Alert> : null}
      {state.status === "success" ? <Alert variant="success">{state.message}</Alert> : null}

      <FormField label="标题" htmlFor="set-title" error={fieldErrors?.title}>
        <Input id="set-title" name="title" defaultValue={set.title} maxLength={120} required />
      </FormField>

      <FormField label="描述" htmlFor="set-description" error={fieldErrors?.description}>
        <Textarea
          id="set-description"
          name="description"
          defaultValue={set.description ?? ""}
          rows={4}
          maxLength={2000}
        />
      </FormField>

      <FormField label="可见性" htmlFor="set-visibility" error={fieldErrors?.visibility}>
        <select
          id="set-visibility"
          name="visibility"
          className={selectClassName}
          defaultValue={set.visibility}
        >
          {VISIBILITIES.map((visibility) => (
            <option key={visibility} value={visibility}>
              {VISIBILITY_LABELS[visibility]}
            </option>
          ))}
        </select>
      </FormField>

      <Button type="submit" variant="outline" disabled={pending} className="w-full">
        {pending ? "保存中…" : "保存题单属性"}
      </Button>
    </form>
  );
}
