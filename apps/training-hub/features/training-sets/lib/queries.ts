import { PAGE_SIZE } from "@yanpb/shared-types";
import type {
  TrainingSet,
  TrainingSetItem,
  TrainingSetPublication,
  TrainingSetSection,
  TrainingSetVersion,
} from "@yanpb/database-types";
import { logServerError, toUserMessage } from "@/lib/errors";
import { createServerClient } from "@/lib/supabase/server";
import { loadProblemsByIds, sanitizeSearchTerm } from "@/features/problems/lib/queries";
import type {
  EditorGroup,
  EditorItem,
  EditorLoadResult,
  TrainingSetEditorData,
  TrainingSetListData,
  TrainingSetListParams,
  TrainingSetListResult,
  TrainingSetListRow,
} from "./types";

const ACTIVE_PUBLICATION_STATUSES: ReadonlyArray<TrainingSetPublication["status"]> = [
  "pending_review",
  "approved",
];

export { buildEditorHref, buildTrainingSetsHref, parseTrainingSetListParams } from "./list-params";

/** "My training sets" listing for the active organization. */
export async function loadTrainingSets(
  orgId: string,
  userId: string,
  params: TrainingSetListParams,
): Promise<TrainingSetListResult> {
  const supabase = await createServerClient();
  const training = supabase.schema("training");

  let query = training.from("training_sets").select("*", { count: "exact" }).eq("org_id", orgId);
  query = query.eq("status", params.trash ? "archived" : "active");
  if (params.trash) query = query.eq("owner_id", userId);
  if (params.visibility) query = query.eq("visibility", params.visibility);
  if (params.q) {
    const term = sanitizeSearchTerm(params.q);
    if (term) query = query.ilike("title", `%${term}%`);
  }

  const from = (params.page - 1) * PAGE_SIZE;
  const {
    data: setRows,
    count,
    error,
  } = await query.order("updated_at", { ascending: false }).range(from, from + PAGE_SIZE - 1);

  if (error) {
    logServerError("trainingSets.loadTrainingSets", error);
    return { ok: false, message: toUserMessage(error) };
  }

  const sets: TrainingSet[] = setRows ?? [];
  const setIds = sets.map((set) => set.id);

  // `latest_version_id` is only writable by definer RPCs (column-level grants exclude
  // it for authenticated), so the current version is derived from version_no instead.
  let versions: TrainingSetVersion[] = [];
  if (setIds.length > 0) {
    const { data, error: versionError } = await training
      .from("training_set_versions")
      .select("*")
      .in("training_set_id", setIds)
      .order("version_no", { ascending: false });
    if (versionError) {
      logServerError("trainingSets.loadTrainingSets.versions", versionError);
      return { ok: false, message: toUserMessage(versionError) };
    }
    versions = data ?? [];
  }
  const currentVersionBySet = new Map<string, TrainingSetVersion>();
  for (const version of versions) {
    if (!currentVersionBySet.has(version.training_set_id)) {
      currentVersionBySet.set(version.training_set_id, version);
    }
  }
  const versionIds = [...currentVersionBySet.values()].map((version) => version.id);

  // Item counts per version: the hand-written types forbid aggregate selects, so count
  // in parallel with `head: true` queries (bounded by the page size).
  const itemCounts = new Map<string, number>();
  await Promise.all(
    versionIds.map(async (versionId) => {
      const { count: itemCount, error: itemError } = await training
        .from("training_set_items")
        .select("id", { count: "exact", head: true })
        .eq("version_id", versionId);
      if (itemError) {
        logServerError("trainingSets.loadTrainingSets.itemCount", itemError);
        itemCounts.set(versionId, 0);
        return;
      }
      itemCounts.set(versionId, itemCount ?? 0);
    }),
  );

  let publications: TrainingSetPublication[] = [];
  if (setIds.length > 0) {
    const { data, error: publicationError } = await training
      .from("training_set_publications")
      .select("*")
      .in("training_set_id", setIds)
      .order("created_at", { ascending: false });
    if (publicationError) {
      logServerError("trainingSets.loadTrainingSets.publications", publicationError);
    } else {
      publications = data ?? [];
    }
  }
  const publicationBySet = new Map<string, TrainingSetPublication>();
  for (const publication of publications) {
    const current = publicationBySet.get(publication.training_set_id);
    if (!current) {
      publicationBySet.set(publication.training_set_id, publication);
      continue;
    }
    const currentActive = ACTIVE_PUBLICATION_STATUSES.includes(current.status);
    const candidateActive = ACTIVE_PUBLICATION_STATUSES.includes(publication.status);
    if (candidateActive && !currentActive)
      publicationBySet.set(publication.training_set_id, publication);
  }

  // Author display names are best-effort: the profiles RLS policy may hide other users.
  const ownerIds = [...new Set(sets.map((set) => set.owner_id))];
  const authorNames = new Map<string, string>();
  if (ownerIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, display_name")
      .in("id", ownerIds);
    for (const profile of profiles ?? []) authorNames.set(profile.id, profile.display_name);
  }

  const rows: TrainingSetListRow[] = sets.map((set) => {
    const version = currentVersionBySet.get(set.id) ?? null;
    return {
      set,
      version,
      itemCount: version ? (itemCounts.get(version.id) ?? 0) : 0,
      latestPublication: publicationBySet.get(set.id) ?? null,
      authorName: authorNames.get(set.owner_id) ?? null,
      isMine: set.owner_id === userId,
    };
  });

  const data: TrainingSetListData = {
    params,
    rows,
    total: count ?? rows.length,
    totalPages: Math.max(1, Math.ceil((count ?? rows.length) / PAGE_SIZE)),
  };
  return { ok: true, data };
}

/** Loads everything the three-column training-set editor needs. */
export async function loadTrainingSetEditorData(
  orgId: string,
  userId: string,
  setId: string,
  requestedVersionId?: string,
): Promise<EditorLoadResult> {
  const supabase = await createServerClient();
  const training = supabase.schema("training");

  const { data: set, error: setError } = await training
    .from("training_sets")
    .select("*")
    .eq("id", setId)
    .eq("status", "active")
    .eq("org_id", orgId)
    .maybeSingle();
  if (setError) {
    logServerError("trainingSets.loadEditorData.set", setError);
    return { status: "error", message: toUserMessage(setError) };
  }
  if (!set) return { status: "not_found" };

  const { data: versionRows, error: versionError } = await training
    .from("training_set_versions")
    .select("*")
    .eq("training_set_id", setId)
    .order("version_no", { ascending: false });
  if (versionError) {
    logServerError("trainingSets.loadEditorData.versions", versionError);
    return { status: "error", message: toUserMessage(versionError) };
  }
  const versions: TrainingSetVersion[] = versionRows ?? [];

  let activeVersion: TrainingSetVersion | null = null;
  if (requestedVersionId) {
    activeVersion = versions.find((version) => version.id === requestedVersionId) ?? null;
  }
  if (!activeVersion) {
    activeVersion =
      versions.find((version) => version.status === "draft") ??
      versions.find((version) => version.status === "published") ??
      versions[0] ??
      null;
  }

  let sections: TrainingSetSection[] = [];
  let items: TrainingSetItem[] = [];
  if (activeVersion) {
    const { data: sectionRows, error: sectionError } = await training
      .from("training_set_sections")
      .select("*")
      .eq("version_id", activeVersion.id)
      .order("sort_order");
    if (sectionError) {
      logServerError("trainingSets.loadEditorData.sections", sectionError);
      return { status: "error", message: toUserMessage(sectionError) };
    }
    sections = sectionRows ?? [];

    const { data: itemRows, error: itemError } = await training
      .from("training_set_items")
      .select("*")
      .eq("version_id", activeVersion.id)
      .order("sort_order");
    if (itemError) {
      logServerError("trainingSets.loadEditorData.items", itemError);
      return { status: "error", message: toUserMessage(itemError) };
    }
    items = itemRows ?? [];
  }

  const problemMap = await loadProblemsByIds(items.map((item) => item.problem_id));

  const groups: EditorGroup[] = sections.map((section) => ({ section, items: [] }));
  const groupBySectionId = new Map<string, EditorGroup>();
  for (const group of groups) {
    if (group.section) groupBySectionId.set(group.section.id, group);
  }
  const ungrouped: EditorGroup = { section: null, items: [] };
  for (const item of items) {
    const editorItem: EditorItem = { item, problem: problemMap.get(item.problem_id) ?? null };
    const group = item.section_id ? groupBySectionId.get(item.section_id) : undefined;
    (group ?? ungrouped).items.push(editorItem);
  }
  if (ungrouped.items.length > 0) groups.push(ungrouped);

  const { data: publicationRows, error: publicationError } = await training
    .from("training_set_publications")
    .select("*")
    .eq("training_set_id", setId)
    .order("created_at", { ascending: false });
  if (publicationError) {
    logServerError("trainingSets.loadEditorData.publications", publicationError);
    return { status: "error", message: toUserMessage(publicationError) };
  }
  const publications: TrainingSetPublication[] = publicationRows ?? [];

  const data: TrainingSetEditorData = {
    set,
    versions,
    activeVersion,
    sections,
    groups,
    publications,
    publishedVersions: versions.filter((version) => version.status === "published"),
    latestPublication: publications[0] ?? null,
    canEdit: activeVersion?.status === "draft",
    isOwner: set.owner_id === userId,
  };
  return { status: "ok", data };
}
