"use client";

import { ITEM_TYPES, ITEM_TYPE_LABELS } from "@yanpb/shared-types";

const selectClassName =
  "h-7 rounded-md border border-input bg-background px-1 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Item-type select inside a server-action form: changing the option submits the
 * enclosing form so the draft row is updated without extra client state.
 */
export function ItemTypeSelect({ defaultValue }: { defaultValue: string }) {
  return (
    <select
      name="itemType"
      defaultValue={defaultValue}
      aria-label="题目类型"
      className={selectClassName}
      onChange={(event) => event.currentTarget.form?.requestSubmit()}
    >
      {ITEM_TYPES.map((itemType) => (
        <option key={itemType} value={itemType}>
          {ITEM_TYPE_LABELS[itemType]}
        </option>
      ))}
    </select>
  );
}
