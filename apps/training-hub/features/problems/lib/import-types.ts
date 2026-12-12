import { z } from "zod";

/** One parsed URL row in the two-phase import wizard. */
export type ImportEntry = {
  platformKey: string;
  platformName: string;
  externalId: string;
  url: string;
  title: string;
  difficultyInternal: number | null;
  /** `duplicate` means the (platform, external_id) pair already exists in the unified bank. */
  status: "new" | "duplicate";
  existingTitle: string | null;
};

export type ImportFailure = { url: string; message: string };

/**
 * Client-visible state of the import wizard. Kept separate from the shared
 * `ActionState` because phase 1 must hand a parsed list back to the client.
 */
export type ImportState =
  | { status: "idle" }
  | { status: "error"; message: string; fieldErrors?: Record<string, string[]> }
  | { status: "parsed"; entries: ImportEntry[]; invalid: string[] }
  | { status: "done"; inserted: number; skipped: number; failed: ImportFailure[] };

/** Validation for the editable second phase of the import wizard. */
export const importEntriesSchema = z
  .array(
    z.object({
      platformKey: z.string().trim().min(1).max(40),
      externalId: z.string().trim().min(1, "缺少原题编号").max(60),
      title: z.string().trim().max(200),
      difficultyInternal: z.number().int().min(1).max(10).nullable(),
    }),
  )
  .min(1, "请至少保留一条待导入题目")
  .max(300, "单次最多导入 300 道题");
