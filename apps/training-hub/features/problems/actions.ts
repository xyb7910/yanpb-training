"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { buildOjProblemUrl, parseOjProblemUrl } from "@yanpb/shared-types";
import type { TrainingTables } from "@yanpb/database-types";
import {
  importProblemUrlsSchema,
  parseForm,
  problemInputSchema,
  zodFieldErrors,
} from "@yanpb/shared-validation";
import { actionError, type ActionState } from "@/lib/action-result";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createServerClient } from "@/lib/supabase/server";
import { getCoachWorkspace } from "./lib/coach-context";
import { expandCsvField, stripEmptyFields } from "./lib/form-data";
import {
  importEntriesSchema,
  type ImportEntry,
  type ImportFailure,
  type ImportState,
} from "./lib/import-types";

type ProblemInsert = TrainingTables["problems"]["Insert"];

const MAX_IMPORT = 300;

/** Manual problem entry (unified problem bank is shared across organizations). */
export async function createProblemAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const workspace = await getCoachWorkspace();
  if (!workspace) return actionError("当前账号没有教练权限，无法录入题目。");

  const supabase = await createServerClient();
  const training = supabase.schema("training");

  const { data: platforms, error: platformError } = await training.from("oj_platforms").select("*");
  if (platformError) {
    logServerError("problems.createProblemAction.platforms", platformError);
    return actionError(toUserMessage(platformError));
  }

  const prepared = expandCsvField(
    stripEmptyFields(formData, [
      "difficultyOriginal",
      "difficultyInternal",
      "summary",
      "competitionTags",
    ]),
    "competitionTags",
  );
  const parsed = parseForm(prepared, problemInputSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);
  const input = parsed.data;

  const platform = (platforms ?? []).find((row) => row.key === input.platformKey);
  if (!platform) return actionError("未找到所选 OJ 平台，请联系平台管理员初始化 OJ 注册表。");

  const { error } = await training
    .from("problems")
    .insert({
      platform_id: platform.id,
      external_id: input.externalId,
      title: input.title,
      url: input.url,
      difficulty_original: input.difficultyOriginal ?? null,
      difficulty_internal: input.difficultyInternal ?? null,
      competition_tags: input.competitionTags ?? [],
      summary: input.summary ?? null,
      created_by: workspace.userId,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return actionError(`该平台下已存在编号为「${input.externalId}」的题目，请勿重复录入。`, {
        externalId: ["该编号已存在，请检查是否重复"],
      });
    }
    logServerError("problems.createProblemAction.insert", error);
    return actionError(toUserMessage(error));
  }

  revalidatePath("/coach/problems");
  redirect(`/coach/problems?created=${encodeURIComponent(input.externalId)}`);
}

/**
 * Import phase 1: parse pasted OJ URLs server-side (no client-side URL parsing),
 * detect duplicates against `(platform_id, external_id)` and return an editable list.
 */
export async function parseImportAction(
  _prev: ImportState,
  formData: FormData,
): Promise<ImportState> {
  const workspace = await getCoachWorkspace();
  if (!workspace) return { status: "error", message: "当前账号没有教练权限，无法导入题目。" };

  const parsedForm = parseForm(formData, importProblemUrlsSchema);
  if (!parsedForm.success) {
    return { status: "error", message: parsedForm.message, fieldErrors: parsedForm.fieldErrors };
  }

  const urls = parsedForm.data.urls.slice(0, MAX_IMPORT);
  if (urls.length === 0) return { status: "error", message: "请粘贴至少一个题目链接。" };

  const supabase = await createServerClient();
  const training = supabase.schema("training");
  const { data: platformRows, error: platformError } = await training
    .from("oj_platforms")
    .select("*");
  if (platformError) {
    logServerError("problems.parseImportAction.platforms", platformError);
    return { status: "error", message: toUserMessage(platformError) };
  }
  const platformByKey = new Map((platformRows ?? []).map((platform) => [platform.key, platform]));

  const invalid: string[] = [];
  const seen = new Set<string>();
  const candidates: Array<{
    platformKey: string;
    externalId: string;
    url: string;
    platformName: string;
  }> = [];

  for (const raw of urls) {
    const parsedUrl = parseOjProblemUrl(raw);
    if (!parsedUrl) {
      invalid.push(raw);
      continue;
    }
    const platform = platformByKey.get(parsedUrl.platformKey);
    if (!platform) {
      invalid.push(raw);
      continue;
    }
    const identity = `${parsedUrl.platformKey}:${parsedUrl.externalId}`;
    if (seen.has(identity)) continue;
    seen.add(identity);
    candidates.push({
      platformKey: parsedUrl.platformKey,
      externalId: parsedUrl.externalId,
      url: parsedUrl.canonicalUrl,
      platformName: platform.name,
    });
  }

  if (candidates.length === 0) {
    return {
      status: "error",
      message: "没有可识别的题目链接（当前支持洛谷 / Codeforces / AtCoder 的题目页链接）。",
      fieldErrors: { urls: ["没有可识别的题目链接"] },
    };
  }

  // Existing problems, grouped by platform to keep the `in()` filters small.
  const existingTitles = new Map<string, string>();
  const idsByPlatform = new Map<string, string[]>();
  for (const candidate of candidates) {
    const bucket = idsByPlatform.get(candidate.platformKey) ?? [];
    bucket.push(candidate.externalId);
    idsByPlatform.set(candidate.platformKey, bucket);
  }
  for (const [platformKey, externalIds] of idsByPlatform) {
    const platform = platformByKey.get(platformKey);
    if (!platform) continue;
    const { data: existing, error } = await training
      .from("problems")
      .select("external_id, title")
      .eq("platform_id", platform.id)
      .in("external_id", externalIds);
    if (error) {
      logServerError("problems.parseImportAction.existing", error);
      return { status: "error", message: toUserMessage(error) };
    }
    for (const row of existing ?? []) {
      existingTitles.set(`${platformKey}:${row.external_id}`, row.title);
    }
  }

  const entries: ImportEntry[] = candidates.map((candidate) => {
    const identity = `${candidate.platformKey}:${candidate.externalId}`;
    const existingTitle = existingTitles.get(identity) ?? null;
    return {
      platformKey: candidate.platformKey,
      externalId: candidate.externalId,
      platformName: candidate.platformName,
      url: candidate.url,
      title: existingTitle ?? candidate.externalId,
      difficultyInternal: null,
      status: existingTitle === null ? "new" : "duplicate",
      existingTitle,
    };
  });

  return { status: "parsed", entries, invalid };
}

/**
 * Import phase 2: batch upsert with `on conflict (platform_id, external_id) do nothing`.
 * Duplicates are skipped by the database, never overwritten.
 */
export async function confirmImportAction(
  _prev: ImportState,
  formData: FormData,
): Promise<ImportState> {
  const workspace = await getCoachWorkspace();
  if (!workspace) return { status: "error", message: "当前账号没有教练权限，无法导入题目。" };

  const raw = formData.get("entries");
  if (typeof raw !== "string" || !raw.trim()) {
    return { status: "error", message: "导入数据已失效，请重新解析链接。" };
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { status: "error", message: "导入数据格式错误，请重新解析链接。" };
  }

  const parsed = importEntriesSchema.safeParse(json);
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "导入数据校验未通过",
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }

  const supabase = await createServerClient();
  const training = supabase.schema("training");
  const { data: platformRows, error: platformError } = await training
    .from("oj_platforms")
    .select("*");
  if (platformError) {
    logServerError("problems.confirmImportAction.platforms", platformError);
    return { status: "error", message: toUserMessage(platformError) };
  }
  const platformByKey = new Map((platformRows ?? []).map((platform) => [platform.key, platform]));

  const rowsByPlatform = new Map<string, ProblemInsert[]>();
  const failed: ImportFailure[] = [];
  const seen = new Set<string>();

  for (const entry of parsed.data) {
    const identity = `${entry.platformKey}:${entry.externalId}`;
    if (seen.has(identity)) continue;
    seen.add(identity);

    const platform = platformByKey.get(entry.platformKey);
    if (!platform) {
      failed.push({ url: entry.externalId, message: `未知 OJ 平台：${entry.platformKey}` });
      continue;
    }
    const canonicalUrl = buildOjProblemUrl(entry.platformKey, entry.externalId);
    if (!canonicalUrl) {
      failed.push({ url: entry.externalId, message: "原题编号格式不正确，无法生成规范链接" });
      continue;
    }
    const title = entry.title.trim()
      ? entry.title.trim().slice(0, 200)
      : `${platform.name} ${entry.externalId}`;
    const bucket = rowsByPlatform.get(platform.id) ?? [];
    bucket.push({
      platform_id: platform.id,
      external_id: entry.externalId,
      title,
      url: canonicalUrl,
      difficulty_original: null,
      difficulty_internal: entry.difficultyInternal,
      competition_tags: [],
      summary: null,
      created_by: workspace.userId,
    });
    rowsByPlatform.set(platform.id, bucket);
  }

  let inserted = 0;
  for (const rows of rowsByPlatform.values()) {
    const { data, error } = await training
      .from("problems")
      .upsert(rows, { onConflict: "platform_id,external_id", ignoreDuplicates: true })
      .select("id");
    if (error) {
      logServerError("problems.confirmImportAction.upsert", error);
      for (const row of rows) {
        failed.push({ url: row.external_id ?? "未知题目", message: toUserMessage(error) });
      }
      continue;
    }
    inserted += data?.length ?? 0;
  }

  revalidatePath("/coach/problems");
  const skipped = seen.size - inserted - failed.length;
  return { status: "done", inserted, skipped: Math.max(0, skipped), failed };
}
