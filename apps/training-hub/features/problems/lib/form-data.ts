/**
 * Small FormData helpers shared by the problems feature (server-side only).
 */

/**
 * Returns a copy of `formData` with empty values removed for the given keys.
 * Zod `.optional()` schemas reject `""` for coercing number fields, so optional
 * fields must be absent rather than blank.
 */
export function stripEmptyFields(formData: FormData, keys: readonly string[]): FormData {
  const next = new FormData();
  for (const [key, value] of formData.entries()) {
    if (keys.includes(key) && typeof value === "string" && value.trim() === "") continue;
    next.append(key, value);
  }
  return next;
}

/** Expands one comma / semicolon separated text field into repeated form entries (Zod array). */
export function expandCsvField(formData: FormData, key: string): FormData {
  const next = new FormData();
  for (const [entryKey, value] of formData.entries()) {
    if (entryKey === key && typeof value === "string") {
      for (const part of value.split(/[,，;；\n]+/)) {
        const trimmed = part.trim();
        if (trimmed) next.append(key, trimmed);
      }
      continue;
    }
    next.append(entryKey, value);
  }
  return next;
}
