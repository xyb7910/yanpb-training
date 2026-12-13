"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { TrainingSetVersion } from "@yanpb/database-types";
import { ITEM_TYPES } from "@yanpb/shared-types";
import {
  parseForm,
  publicationInputSchema,
  publishVersionSchema,
  trainingSetInputSchema,
} from "@yanpb/shared-validation";
import { actionError, actionSuccess, formValue, type ActionState } from "@/lib/action-result";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createServerClient, type SupabaseServerClient } from "@/lib/supabase/server";
import { getCoachWorkspace, type CoachWorkspace } from "@/features/problems/lib/coach-context";
import { stripEmptyFields } from "@/features/problems/lib/form-data";
import type { TrainingClient } from "@/features/problems/lib/training-client";
import { buildTrainingSetsHref, parseTrainingSetListParams } from "./lib/list-params";
import { buildPublicationSlug } from "./lib/slug";

type SetContext = {
  workspace: CoachWorkspace;
  supabase: SupabaseServerClient;
  training: TrainingClient;
  set: {
    id: string;
    org_id: string;
    owner_id: string;
    title: string;
    description: string | null;
    visibility: string;
  };
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

async function loadSetContext(
  setId: string,
): Promise<{ ok: true; ctx: SetContext } | { ok: false; message: string }> {
  if (!isUuid(setId)) return { ok: false, message: "题单不存在或已被删除。" };

  const workspace = await getCoachWorkspace();
  if (!workspace) return { ok: false, message: "当前账号没有教练权限。" };

  const supabase = await createServerClient();
  const training = supabase.schema("training");
  const { data: set, error } = await training
    .from("training_sets")
    .select("*")
    .eq("id", setId)
    .eq("status", "active")
    .eq("org_id", workspace.org.id)
    .maybeSingle();

  if (error) {
    logServerError("trainingSets.loadSetContext", error);
    return { ok: false, message: toUserMessage(error) };
  }
  // Cross-organization and missing resources are indistinguishable on purpose.
  if (!set) return { ok: false, message: "题单不存在或你没有访问权限。" };

  return {
    ok: true,
    ctx: {
      workspace,
      supabase,
      training,
      set: {
        id: set.id,
        org_id: set.org_id,
        owner_id: set.owner_id,
        title: set.title,
        description: set.description,
        visibility: set.visibility,
      },
    },
  };
}

async function findDraftVersion(ctx: SetContext): Promise<TrainingSetVersion | null> {
  const { data } = await ctx.training
    .from("training_set_versions")
    .select("*")
    .eq("training_set_id", ctx.set.id)
    .eq("status", "draft")
    .order("version_no", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

async function loadDraftVersion(
  ctx: SetContext,
  versionId: string,
): Promise<{ ok: true; version: TrainingSetVersion } | { ok: false; message: string }> {
  if (!isUuid(versionId)) return { ok: false, message: "版本不存在。" };
  const { data: version, error } = await ctx.training
    .from("training_set_versions")
    .select("*")
    .eq("id", versionId)
    .eq("training_set_id", ctx.set.id)
    .maybeSingle();
  if (error) {
    logServerError("trainingSets.loadDraftVersion", error);
    return { ok: false, message: toUserMessage(error) };
  }
  if (!version) return { ok: false, message: "版本不存在。" };
  if (version.status !== "draft") {
    return { ok: false, message: "该版本已发布，历史版本不可修改。请先基于已发布版本创建新草稿。" };
  }
  return { ok: true, version };
}

function redirectToEditor(
  setId: string,
  extra: { error?: string; ok?: string; version?: string },
): never {
  const search = new URLSearchParams();
  if (extra.error) search.set("error", extra.error);
  if (extra.ok) search.set("ok", extra.ok);
  if (extra.version) search.set("version", extra.version);
  const query = search.toString();
  redirect(`/coach/training-sets/${setId}${query ? `?${query}` : ""}`);
}

function revalidateSet(setId: string): void {
  revalidatePath(`/coach/training-sets/${setId}`);
  revalidatePath("/coach/training-sets");
}

const sectionFormSchema = z.object({
  setId: z.string().uuid("题单参数不正确"),
  versionId: z.string().uuid("版本参数不正确"),
  sectionId: z.string().uuid().optional(),
  title: z.string().trim().min(1, "请填写分组名称").max(60, "分组名称最多 60 个字符"),
});

const versionItemFormSchema = z.object({
  setId: z.string().uuid("题单参数不正确"),
  versionId: z.string().uuid("版本参数不正确"),
  itemId: z.string().uuid().optional(),
  problemId: z.string().uuid().optional(),
  sectionId: z.string().uuid().optional(),
});

const moveFormSchema = z.object({
  setId: z.string().uuid("题单参数不正确"),
  versionId: z.string().uuid("版本参数不正确"),
  targetId: z.string().uuid(),
  direction: z.enum(["up", "down"]),
});

const itemTypeFormSchema = z.object({
  setId: z.string().uuid(),
  versionId: z.string().uuid(),
  itemId: z.string().uuid(),
  itemType: z.enum(ITEM_TYPES),
});

/* -------------------------------------------------------------------------- */
/* Training set creation                                                      */
/* -------------------------------------------------------------------------- */

/** Creates a training set plus its initial draft version (version_no = 1). */
export async function createTrainingSetAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const workspace = await getCoachWorkspace();
  if (!workspace) return actionError("当前账号没有教练权限，无法创建题单。");

  if (workspace.org.id !== formData.get("orgId"))
    return actionError("当前机构已更换，请刷新页面确认所属机构后再创建。");
  const parsed = parseForm(stripEmptyFields(formData, ["description"]), trainingSetInputSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);
  const input = parsed.data;

  const supabase = await createServerClient();
  const training = supabase.schema("training");

  const { data: set, error: setError } = await training
    .from("training_sets")
    .insert({
      org_id: workspace.org.id,
      owner_id: workspace.userId,
      title: input.title,
      description: input.description ?? null,
      visibility: input.visibility,
      status: "active",
    })
    .select("id")
    .single();

  if (setError || !set) {
    logServerError("trainingSets.createTrainingSetAction.set", setError);
    return actionError(toUserMessage(setError ?? "创建题单失败"));
  }

  const { data: version, error: versionError } = await training
    .from("training_set_versions")
    .insert({
      training_set_id: set.id,
      version_no: 1,
      status: "draft",
      title_snapshot: input.title,
      description_snapshot: input.description ?? null,
      created_by: workspace.userId,
      note: "初始草稿",
    })
    .select("id")
    .single();

  if (versionError || !version) {
    logServerError("trainingSets.createTrainingSetAction.version", versionError);
    revalidatePath("/coach/training-sets");
    redirect(
      `/coach/training-sets/${set.id}?error=${encodeURIComponent(
        "题单已创建，但初始草稿版本创建失败。请在编辑器中点击「创建草稿版本」重试。",
      )}`,
    );
  }

  // NOTE: `training_sets.latest_version_id` is intentionally NOT written here.
  // Migration 0105 grants column-level UPDATE only on (title, description, visibility,
  // status); the pointer is maintained by the `publish_training_set_version` RPC.
  revalidatePath("/coach/training-sets");
  redirect(`/coach/training-sets/${set.id}`);
}

/* -------------------------------------------------------------------------- */
/* Training set properties                                                    */
/* -------------------------------------------------------------------------- */

/** Updates title / description / visibility and keeps the current draft snapshot in sync. */
export async function updateTrainingSetAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const setId = formValue(formData, "setId");
  const loaded = await loadSetContext(setId);
  if (!loaded.ok) return actionError(loaded.message);
  const { ctx } = loaded;

  const parsed = parseForm(stripEmptyFields(formData, ["description"]), trainingSetInputSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);
  const input = parsed.data;

  const { error } = await ctx.training
    .from("training_sets")
    .update({
      title: input.title,
      description: input.description ?? null,
      visibility: input.visibility,
    })
    .eq("id", ctx.set.id)
    .eq("org_id", ctx.workspace.org.id);
  if (error) {
    logServerError("trainingSets.updateTrainingSetAction", error);
    return actionError(toUserMessage(error));
  }

  const draft = await findDraftVersion(ctx);
  if (draft) {
    const { error: snapshotError } = await ctx.training
      .from("training_set_versions")
      .update({ title_snapshot: input.title, description_snapshot: input.description ?? null })
      .eq("id", draft.id)
      .eq("status", "draft");
    if (snapshotError) {
      logServerError("trainingSets.updateTrainingSetAction.snapshot", snapshotError);
      return actionError("题单属性已保存，但草稿版本快照更新失败，请稍后重试。");
    }
  }

  revalidateSet(ctx.set.id);
  return actionSuccess("题单属性已保存");
}

/* -------------------------------------------------------------------------- */
/* Version lifecycle                                                          */
/* -------------------------------------------------------------------------- */

/** Publishes the current draft through the database RPC (immutability enforced there). */
export async function publishVersionAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = parseForm(stripEmptyFields(formData, ["note"]), publishVersionSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const loaded = await loadSetContext(parsed.data.setId);
  if (!loaded.ok) return actionError(loaded.message);
  const { ctx } = loaded;

  const draft = await findDraftVersion(ctx);
  if (!draft) return actionError("当前没有可发布的草稿版本；已发布版本不可再次发布。");

  const { error } = await ctx.training.rpc("publish_training_set_version", {
    p_set_id: ctx.set.id,
    p_note: parsed.data.note ?? null,
  });

  if (error) {
    logServerError("trainingSets.publishVersionAction", error);
    return actionError(toUserMessage(error));
  }

  revalidateSet(ctx.set.id);
  redirectToEditor(ctx.set.id, { version: draft.id, ok: "版本已发布，可以分发给班级或学生。" });
}

/** Creates a new draft, optionally copying all sections/items from a published version. */
export async function createDraftVersionAction(formData: FormData): Promise<void> {
  const setId = formValue(formData, "setId");
  const sourceVersionId = formValue(formData, "sourceVersionId");

  const loaded = await loadSetContext(setId);
  if (!loaded.ok) {
    revalidatePath("/coach/training-sets");
    redirect(`/coach/training-sets?error=${encodeURIComponent(loaded.message)}`);
  }
  const { ctx } = loaded;

  const existingDraft = await findDraftVersion(ctx);
  if (existingDraft) {
    redirectToEditor(ctx.set.id, {
      error: "已存在草稿版本，请继续编辑或先发布当前草稿。",
      version: existingDraft.id,
    });
  }

  const { data: versionRows, error: versionError } = await ctx.training
    .from("training_set_versions")
    .select("*")
    .eq("training_set_id", ctx.set.id)
    .order("version_no", { ascending: false });
  if (versionError) {
    logServerError("trainingSets.createDraftVersionAction.versions", versionError);
    redirectToEditor(ctx.set.id, { error: toUserMessage(versionError) });
  }
  const versions: TrainingSetVersion[] = versionRows ?? [];
  const maxVersionNo = versions.reduce((max, version) => Math.max(max, version.version_no), 0);
  const source =
    (sourceVersionId
      ? versions.find((version) => version.id === sourceVersionId && version.status === "published")
      : null) ??
    versions.find((version) => version.status === "published") ??
    null;

  const { data: newVersion, error: insertError } = await ctx.training
    .from("training_set_versions")
    .insert({
      training_set_id: ctx.set.id,
      version_no: maxVersionNo + 1,
      status: "draft",
      title_snapshot: ctx.set.title,
      description_snapshot: ctx.set.description,
      created_by: ctx.workspace.userId,
      parent_version_id: source?.id ?? null,
      note: source ? `基于版本 v${source.version_no} 创建` : "新建草稿",
    })
    .select("id")
    .single();

  if (insertError || !newVersion) {
    logServerError("trainingSets.createDraftVersionAction.insert", insertError);
    redirectToEditor(ctx.set.id, { error: toUserMessage(insertError ?? "创建草稿版本失败") });
  }

  if (source) {
    const { data: sourceSections, error: sectionError } = await ctx.training
      .from("training_set_sections")
      .select("*")
      .eq("version_id", source.id)
      .order("sort_order");
    if (sectionError) {
      logServerError("trainingSets.createDraftVersionAction.sections", sectionError);
      redirectToEditor(ctx.set.id, { error: toUserMessage(sectionError), version: newVersion.id });
    }
    const sections = sourceSections ?? [];
    const sectionIdMap = new Map<string, string>();

    if (sections.length > 0) {
      const { data: insertedSections, error: sectionInsertError } = await ctx.training
        .from("training_set_sections")
        .insert(
          sections.map((section) => ({
            version_id: newVersion.id,
            title: section.title,
            sort_order: section.sort_order,
          })),
        )
        .select("*");
      if (sectionInsertError) {
        logServerError("trainingSets.createDraftVersionAction.insertSections", sectionInsertError);
        redirectToEditor(ctx.set.id, {
          error: toUserMessage(sectionInsertError),
          version: newVersion.id,
        });
      }
      for (const section of sections) {
        const match = (insertedSections ?? []).find(
          (inserted) =>
            inserted.title === section.title && inserted.sort_order === section.sort_order,
        );
        if (match) sectionIdMap.set(section.id, match.id);
      }
    }

    const { data: sourceItems, error: itemError } = await ctx.training
      .from("training_set_items")
      .select("*")
      .eq("version_id", source.id)
      .order("sort_order");
    if (itemError) {
      logServerError("trainingSets.createDraftVersionAction.items", itemError);
      redirectToEditor(ctx.set.id, { error: toUserMessage(itemError), version: newVersion.id });
    }
    const items = sourceItems ?? [];
    if (items.length > 0) {
      const { error: itemInsertError } = await ctx.training.from("training_set_items").insert(
        items.map((item) => ({
          version_id: newVersion.id,
          section_id: item.section_id ? (sectionIdMap.get(item.section_id) ?? null) : null,
          problem_id: item.problem_id,
          item_type: item.item_type,
          sort_order: item.sort_order,
          note: item.note,
        })),
      );
      if (itemInsertError) {
        logServerError("trainingSets.createDraftVersionAction.insertItems", itemInsertError);
        redirectToEditor(ctx.set.id, {
          error: toUserMessage(itemInsertError),
          version: newVersion.id,
        });
      }
    }
  }

  // `latest_version_id` is RPC-maintained (column-level grants exclude it); the editor
  // resolves the active version from `version_no` / `status` instead.
  revalidateSet(ctx.set.id);
  redirect(`/coach/training-sets/${ctx.set.id}`);
}

/* -------------------------------------------------------------------------- */
/* Items & sections (draft versions only)                                     */
/* -------------------------------------------------------------------------- */

export async function addProblemToVersionAction(formData: FormData): Promise<void> {
  const parsed = versionItemFormSchema.safeParse({
    setId: formValue(formData, "setId"),
    versionId: formValue(formData, "versionId"),
    problemId: formValue(formData, "problemId"),
    sectionId: formValue(formData, "sectionId") || undefined,
  });
  if (!parsed.success) {
    redirect(
      `/coach/training-sets?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "参数不正确")}`,
    );
  }
  const { setId, versionId, problemId, sectionId } = parsed.data;

  const loaded = await loadSetContext(setId);
  if (!loaded.ok) redirectToEditor(setId, { error: loaded.message });
  const { ctx } = loaded;

  const draft = await loadDraftVersion(ctx, versionId);
  if (!draft.ok) redirectToEditor(ctx.set.id, { error: draft.message, version: versionId });
  if (!problemId) redirectToEditor(ctx.set.id, { error: "题目参数缺失", version: versionId });

  const { data: problem } = await ctx.training
    .from("problems")
    .select("id")
    .eq("id", problemId)
    .maybeSingle();
  if (!problem) redirectToEditor(ctx.set.id, { error: "题目不存在或已被删除", version: versionId });

  let validSectionId: string | null = null;
  if (sectionId) {
    const { data: section } = await ctx.training
      .from("training_set_sections")
      .select("id")
      .eq("id", sectionId)
      .eq("version_id", draft.version.id)
      .maybeSingle();
    validSectionId = section?.id ?? null;
  }

  const { data: lastItem } = await ctx.training
    .from("training_set_items")
    .select("sort_order")
    .eq("version_id", draft.version.id)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const sortOrder = (lastItem?.sort_order ?? -1) + 1;

  const { error } = await ctx.training.from("training_set_items").insert({
    version_id: draft.version.id,
    section_id: validSectionId,
    problem_id: problemId,
    item_type: "required",
    sort_order: sortOrder,
  });

  if (error) {
    if (error.code === "23505") {
      redirectToEditor(ctx.set.id, {
        error: "该题目已在本版本中，无需重复添加。",
        version: draft.version.id,
      });
    }
    logServerError("trainingSets.addProblemToVersionAction", error);
    redirectToEditor(ctx.set.id, { error: toUserMessage(error), version: draft.version.id });
  }

  revalidateSet(ctx.set.id);
  redirectToEditor(ctx.set.id, { ok: "题目已加入题单", version: draft.version.id });
}

export async function removeItemAction(formData: FormData): Promise<void> {
  const parsed = versionItemFormSchema.safeParse({
    setId: formValue(formData, "setId"),
    versionId: formValue(formData, "versionId"),
    itemId: formValue(formData, "itemId"),
  });
  if (!parsed.success) {
    redirect(`/coach/training-sets?error=${encodeURIComponent("参数不正确")}`);
  }
  const { setId, versionId, itemId } = parsed.data;

  const loaded = await loadSetContext(setId);
  if (!loaded.ok) redirectToEditor(setId, { error: loaded.message });
  const { ctx } = loaded;
  const draft = await loadDraftVersion(ctx, versionId);
  if (!draft.ok) redirectToEditor(ctx.set.id, { error: draft.message, version: versionId });
  if (!itemId) redirectToEditor(ctx.set.id, { error: "题目参数缺失", version: versionId });

  const { error } = await ctx.training
    .from("training_set_items")
    .delete()
    .eq("id", itemId)
    .eq("version_id", draft.version.id);
  if (error) {
    logServerError("trainingSets.removeItemAction", error);
    redirectToEditor(ctx.set.id, { error: toUserMessage(error), version: draft.version.id });
  }

  revalidateSet(ctx.set.id);
  redirectToEditor(ctx.set.id, { ok: "题目已移出题单", version: draft.version.id });
}

export async function moveItemAction(formData: FormData): Promise<void> {
  const parsed = moveFormSchema.safeParse({
    setId: formValue(formData, "setId"),
    versionId: formValue(formData, "versionId"),
    targetId: formValue(formData, "targetId"),
    direction: formValue(formData, "direction"),
  });
  if (!parsed.success) {
    redirect(`/coach/training-sets?error=${encodeURIComponent("参数不正确")}`);
  }
  const { setId, versionId, targetId, direction } = parsed.data;

  const loaded = await loadSetContext(setId);
  if (!loaded.ok) redirectToEditor(setId, { error: loaded.message });
  const { ctx } = loaded;
  const draft = await loadDraftVersion(ctx, versionId);
  if (!draft.ok) redirectToEditor(ctx.set.id, { error: draft.message, version: versionId });

  const { data: itemRows, error: itemError } = await ctx.training
    .from("training_set_items")
    .select("*")
    .eq("version_id", draft.version.id)
    .order("sort_order");
  if (itemError) {
    logServerError("trainingSets.moveItemAction.load", itemError);
    redirectToEditor(ctx.set.id, { error: toUserMessage(itemError), version: draft.version.id });
  }
  const items = itemRows ?? [];
  const target = items.find((item) => item.id === targetId);
  if (!target) redirectToEditor(ctx.set.id, { error: "题目不存在", version: draft.version.id });

  // Move within the target item's own section (sort_order is global per version,
  // so neighbours must be computed inside the same section bucket).
  const sameSection = items.filter((item) => item.section_id === target.section_id);
  const index = sameSection.findIndex((item) => item.id === targetId);
  const neighborIndex = direction === "up" ? index - 1 : index + 1;
  const neighbor =
    neighborIndex >= 0 && neighborIndex < sameSection.length
      ? sameSection[neighborIndex]
      : undefined;
  if (!neighbor) {
    redirectToEditor(ctx.set.id, {
      error: direction === "up" ? "已经是当前分组的第一题" : "已经是当前分组的最后一题",
      version: draft.version.id,
    });
  }

  const { error: firstError } = await ctx.training
    .from("training_set_items")
    .update({ sort_order: neighbor.sort_order })
    .eq("id", target.id);
  if (firstError) {
    logServerError("trainingSets.moveItemAction.first", firstError);
    redirectToEditor(ctx.set.id, { error: toUserMessage(firstError), version: draft.version.id });
  }
  const { error: secondError } = await ctx.training
    .from("training_set_items")
    .update({ sort_order: target.sort_order })
    .eq("id", neighbor.id);
  if (secondError) {
    logServerError("trainingSets.moveItemAction.second", secondError);
    redirectToEditor(ctx.set.id, { error: toUserMessage(secondError), version: draft.version.id });
  }

  revalidateSet(ctx.set.id);
  redirectToEditor(ctx.set.id, { version: draft.version.id });
}

export async function setItemTypeAction(formData: FormData): Promise<void> {
  const parsed = itemTypeFormSchema.safeParse({
    setId: formValue(formData, "setId"),
    versionId: formValue(formData, "versionId"),
    itemId: formValue(formData, "itemId"),
    itemType: formValue(formData, "itemType"),
  });
  if (!parsed.success) {
    redirect(`/coach/training-sets?error=${encodeURIComponent("题目类型不正确")}`);
  }
  const { setId, versionId, itemId, itemType } = parsed.data;

  const loaded = await loadSetContext(setId);
  if (!loaded.ok) redirectToEditor(setId, { error: loaded.message });
  const { ctx } = loaded;
  const draft = await loadDraftVersion(ctx, versionId);
  if (!draft.ok) redirectToEditor(ctx.set.id, { error: draft.message, version: versionId });

  const { error } = await ctx.training
    .from("training_set_items")
    .update({ item_type: itemType })
    .eq("id", itemId)
    .eq("version_id", draft.version.id);
  if (error) {
    logServerError("trainingSets.setItemTypeAction", error);
    redirectToEditor(ctx.set.id, { error: toUserMessage(error), version: draft.version.id });
  }

  revalidateSet(ctx.set.id);
  redirectToEditor(ctx.set.id, { ok: "题目类型已更新", version: draft.version.id });
}

export async function addSectionAction(formData: FormData): Promise<void> {
  const parsed = sectionFormSchema.safeParse({
    setId: formValue(formData, "setId"),
    versionId: formValue(formData, "versionId"),
    title: formValue(formData, "title"),
  });
  if (!parsed.success) {
    redirect(
      `/coach/training-sets?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "参数不正确")}`,
    );
  }
  const { setId, versionId, title } = parsed.data;

  const loaded = await loadSetContext(setId);
  if (!loaded.ok) redirectToEditor(setId, { error: loaded.message });
  const { ctx } = loaded;
  const draft = await loadDraftVersion(ctx, versionId);
  if (!draft.ok) redirectToEditor(ctx.set.id, { error: draft.message, version: versionId });

  const { data: lastSection } = await ctx.training
    .from("training_set_sections")
    .select("sort_order")
    .eq("version_id", draft.version.id)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const sortOrder = (lastSection?.sort_order ?? -1) + 1;

  const { error } = await ctx.training
    .from("training_set_sections")
    .insert({ version_id: draft.version.id, title, sort_order: sortOrder });
  if (error) {
    logServerError("trainingSets.addSectionAction", error);
    redirectToEditor(ctx.set.id, { error: toUserMessage(error), version: draft.version.id });
  }

  revalidateSet(ctx.set.id);
  redirectToEditor(ctx.set.id, { ok: "分组已创建", version: draft.version.id });
}

export async function renameSectionAction(formData: FormData): Promise<void> {
  const parsed = sectionFormSchema.safeParse({
    setId: formValue(formData, "setId"),
    versionId: formValue(formData, "versionId"),
    sectionId: formValue(formData, "sectionId"),
    title: formValue(formData, "title"),
  });
  if (!parsed.success || !parsed.data.sectionId) {
    redirect(`/coach/training-sets?error=${encodeURIComponent("参数不正确")}`);
  }
  const { setId, versionId, sectionId, title } = parsed.data;

  const loaded = await loadSetContext(setId);
  if (!loaded.ok) redirectToEditor(setId, { error: loaded.message });
  const { ctx } = loaded;
  const draft = await loadDraftVersion(ctx, versionId);
  if (!draft.ok) redirectToEditor(ctx.set.id, { error: draft.message, version: versionId });

  const { error } = await ctx.training
    .from("training_set_sections")
    .update({ title })
    .eq("id", sectionId)
    .eq("version_id", draft.version.id);
  if (error) {
    logServerError("trainingSets.renameSectionAction", error);
    redirectToEditor(ctx.set.id, { error: toUserMessage(error), version: draft.version.id });
  }

  revalidateSet(ctx.set.id);
  redirectToEditor(ctx.set.id, { ok: "分组已重命名", version: draft.version.id });
}

export async function moveSectionAction(formData: FormData): Promise<void> {
  const parsed = moveFormSchema.safeParse({
    setId: formValue(formData, "setId"),
    versionId: formValue(formData, "versionId"),
    targetId: formValue(formData, "targetId"),
    direction: formValue(formData, "direction"),
  });
  if (!parsed.success) {
    redirect(`/coach/training-sets?error=${encodeURIComponent("参数不正确")}`);
  }
  const { setId, versionId, targetId, direction } = parsed.data;

  const loaded = await loadSetContext(setId);
  if (!loaded.ok) redirectToEditor(setId, { error: loaded.message });
  const { ctx } = loaded;
  const draft = await loadDraftVersion(ctx, versionId);
  if (!draft.ok) redirectToEditor(ctx.set.id, { error: draft.message, version: versionId });

  const { data: sectionRows, error: sectionError } = await ctx.training
    .from("training_set_sections")
    .select("*")
    .eq("version_id", draft.version.id)
    .order("sort_order");
  if (sectionError) {
    logServerError("trainingSets.moveSectionAction.load", sectionError);
    redirectToEditor(ctx.set.id, { error: toUserMessage(sectionError), version: draft.version.id });
  }
  const sections = sectionRows ?? [];
  const index = sections.findIndex((section) => section.id === targetId);
  const neighborIndex = direction === "up" ? index - 1 : index + 1;
  const current = index >= 0 ? sections[index] : undefined;
  const neighbor =
    neighborIndex >= 0 && neighborIndex < sections.length ? sections[neighborIndex] : undefined;
  if (!current || !neighbor) {
    redirectToEditor(ctx.set.id, {
      error: direction === "up" ? "已经是第一个分组" : "已经是最后一个分组",
      version: draft.version.id,
    });
  }

  // `unique(version_id, sort_order)` forbids a direct swap: park the moved row on a
  // temporary sort order, shift the neighbour, then restore the moved row.
  const TEMP_SORT_ORDER = 1_000_000 + index;
  const { error: parkError } = await ctx.training
    .from("training_set_sections")
    .update({ sort_order: TEMP_SORT_ORDER })
    .eq("id", current.id);
  if (parkError) {
    logServerError("trainingSets.moveSectionAction.park", parkError);
    redirectToEditor(ctx.set.id, { error: toUserMessage(parkError), version: draft.version.id });
  }
  const { error: neighborError } = await ctx.training
    .from("training_set_sections")
    .update({ sort_order: current.sort_order })
    .eq("id", neighbor.id);
  if (neighborError) {
    logServerError("trainingSets.moveSectionAction.neighbor", neighborError);
    redirectToEditor(ctx.set.id, {
      error: toUserMessage(neighborError),
      version: draft.version.id,
    });
  }
  const { error: restoreError } = await ctx.training
    .from("training_set_sections")
    .update({ sort_order: neighbor.sort_order })
    .eq("id", current.id);
  if (restoreError) {
    logServerError("trainingSets.moveSectionAction.restore", restoreError);
    redirectToEditor(ctx.set.id, { error: toUserMessage(restoreError), version: draft.version.id });
  }

  revalidateSet(ctx.set.id);
  redirectToEditor(ctx.set.id, { version: draft.version.id });
}

/* -------------------------------------------------------------------------- */
/* Marketplace publication                                                    */
/* -------------------------------------------------------------------------- */

export async function publishToMarketplaceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = parseForm(
    stripEmptyFields(formData, ["summary", "category"]),
    publicationInputSchema,
  );
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);
  const input = parsed.data;

  const loaded = await loadSetContext(input.setId);
  if (!loaded.ok) return actionError(loaded.message);
  const { ctx } = loaded;

  if (ctx.set.visibility !== "public") {
    return actionError("请先把题单可见性设置为「公开市场」，再提交上架审核。");
  }

  const { data: version, error: versionError } = await ctx.training
    .from("training_set_versions")
    .select("*")
    .eq("id", input.versionId)
    .eq("training_set_id", ctx.set.id)
    .maybeSingle();
  if (versionError) {
    logServerError("trainingSets.publishToMarketplaceAction.version", versionError);
    return actionError(toUserMessage(versionError));
  }
  if (!version) return actionError("选择的版本不存在。");
  if (version.status !== "published") return actionError("只有已发布的版本才能提交公开市场上架。");

  const { data: existing } = await ctx.training
    .from("training_set_publications")
    .select("id, status")
    .eq("training_set_id", ctx.set.id)
    .in("status", ["pending_review", "approved"])
    .limit(1)
    .maybeSingle();
  if (existing) {
    return actionError("该题单已有待审核或已上架的记录，请勿重复提交。");
  }

  const { error } = await ctx.training.from("training_set_publications").insert({
    training_set_id: ctx.set.id,
    version_id: version.id,
    slug: buildPublicationSlug(input.title),
    title: input.title,
    summary: input.summary ?? null,
    category: input.category ?? null,
    license: input.license,
    status: "pending_review",
    submitted_at: new Date().toISOString(),
  });

  if (error) {
    logServerError("trainingSets.publishToMarketplaceAction.insert", error);
    return actionError(toUserMessage(error));
  }

  revalidateSet(ctx.set.id);
  return actionSuccess("已提交上架审核，请等待平台管理员审核");
}

export async function changeSetStatus(_prev: ActionState, form: FormData): Promise<ActionState> {
  const setId = formValue(form, "id");
  const intent = formValue(form, "intent");
  if (!isUuid(setId) || (intent !== "archive" && intent !== "restore")) {
    return actionError("题单或操作无效，请刷新后重试。");
  }
  const workspace = await getCoachWorkspace();
  if (!workspace) return actionError("当前账号没有教练权限。");
  const training = (await createServerClient()).schema("training");
  const restore = intent === "restore";
  const current = restore ? "archived" : "active";
  const { data: set, error: readError } = await training
    .from("training_sets")
    .select("id, updated_at")
    .eq("id", setId)
    .eq("org_id", workspace.org.id)
    .eq("owner_id", workspace.userId)
    .eq("status", current)
    .maybeSingle();
  if (readError) return actionError(toUserMessage(readError));
  if (!set) return actionError("题单状态已变化，或你无权操作该题单。请刷新后重试。");
  if (!restore) {
    const { data: publication, error } = await training
      .from("training_set_publications")
      .select("status")
      .eq("training_set_id", set.id)
      .in("status", ["approved", "pending_review"])
      .limit(1)
      .maybeSingle();
    if (error) return actionError(toUserMessage(error));
    if (publication)
      return actionError(
        publication.status === "approved"
          ? "该题单已在市场上架，请先联系平台管理员下架。"
          : "该题单正在上架审核中，请先联系平台管理员处理审核。",
      );
  }
  const { data: updated, error } = await training
    .from("training_sets")
    .update({ status: restore ? "active" : "archived" })
    .eq("id", set.id)
    .eq("org_id", workspace.org.id)
    .eq("owner_id", workspace.userId)
    .eq("status", current)
    .eq("updated_at", set.updated_at)
    .select("id")
    .maybeSingle();
  if (error) return actionError(toUserMessage(error));
  if (!updated) return actionError("题单已发生变化，请刷新后重试。");
  revalidateSet(set.id);
  revalidatePath("/coach/dashboard");
  revalidatePath("/coach/assignments/new");
  revalidatePath("/coach/contests/new");
  const params = parseTrainingSetListParams({
    page: formValue(form, "page"),
    q: formValue(form, "q"),
    visibility: formValue(form, "visibility"),
    trash: restore ? "1" : undefined,
  });
  redirect(
    buildTrainingSetsHref(params) +
      "&ok=" +
      encodeURIComponent(restore ? "题单已恢复到题单列表" : "题单已移入回收站，可在回收站恢复"),
  );
}
