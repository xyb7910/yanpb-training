import { VISIBILITIES, type VisibilityName } from "@yanpb/shared-types";
import type { TrainingSetListParams } from "./types";

/**
 * Pure list/URL helpers shared by server queries and client filter controls.
 * No server-only imports allowed here.
 */

export function parseTrainingSetListParams(
  raw: Record<string, string | string[] | undefined>,
): TrainingSetListParams {
  const qRaw = Array.isArray(raw.q) ? raw.q[0] : raw.q;
  const q = typeof qRaw === "string" ? qRaw.trim().slice(0, 120) : "";

  const visibilityRaw = Array.isArray(raw.visibility) ? raw.visibility[0] : raw.visibility;
  const visibility =
    typeof visibilityRaw === "string" && (VISIBILITIES as readonly string[]).includes(visibilityRaw)
      ? (visibilityRaw as VisibilityName)
      : undefined;

  const pageRaw = Array.isArray(raw.page) ? raw.page[0] : raw.page;
  const parsedPage = Number.parseInt(typeof pageRaw === "string" ? pageRaw : "", 10);
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  return { q, visibility, page, trash: raw.trash === "1" };
}

export function buildTrainingSetsHref(params: TrainingSetListParams, page = params.page): string {
  const search = new URLSearchParams();
  if (params.trash) search.set("trash", "1");
  if (params.q) search.set("q", params.q);
  if (params.visibility) search.set("visibility", params.visibility);
  search.set("page", String(page));
  return `/coach/training-sets?${search.toString()}`;
}

export function buildEditorHref(
  setId: string,
  extra?: { version?: string | null; pq?: string },
): string {
  const search = new URLSearchParams();
  if (extra?.version) search.set("version", extra.version);
  if (extra?.pq) search.set("pq", extra.pq);
  const query = search.toString();
  return `/coach/training-sets/${setId}${query ? `?${query}` : ""}`;
}
