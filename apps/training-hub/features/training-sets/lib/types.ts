import type {
  OjPlatform,
  Problem,
  Tag,
  TrainingSet,
  TrainingSetItem,
  TrainingSetPublication,
  TrainingSetSection,
  TrainingSetVersion,
} from "@yanpb/database-types";
import type { VisibilityName } from "@yanpb/shared-types";

export type TrainingSetListParams = {
  q: string;
  trash?: boolean;
  visibility?: VisibilityName;
  page: number;
};

export type TrainingSetListRow = {
  set: TrainingSet;
  version: TrainingSetVersion | null;
  itemCount: number;
  latestPublication: TrainingSetPublication | null;
  authorName: string | null;
  isMine: boolean;
};

export type TrainingSetListData = {
  params: TrainingSetListParams;
  rows: TrainingSetListRow[];
  total: number;
  totalPages: number;
};

export type TrainingSetListResult =
  { ok: true; data: TrainingSetListData } | { ok: false; message: string };

export type EditorProblem = {
  problem: Problem;
  platform: OjPlatform | null;
  tags: Tag[];
};

export type EditorItem = {
  item: TrainingSetItem;
  problem: EditorProblem | null;
};

/** Items grouped by section; `section === null` is the ungrouped bucket (rendered last). */
export type EditorGroup = {
  section: TrainingSetSection | null;
  items: EditorItem[];
};

export type TrainingSetEditorData = {
  set: TrainingSet;
  versions: TrainingSetVersion[];
  activeVersion: TrainingSetVersion | null;
  sections: TrainingSetSection[];
  groups: EditorGroup[];
  publications: TrainingSetPublication[];
  publishedVersions: TrainingSetVersion[];
  latestPublication: TrainingSetPublication | null;
  canEdit: boolean;
  isOwner: boolean;
};

export type EditorLoadResult =
  | { status: "ok"; data: TrainingSetEditorData }
  | { status: "not_found" }
  | { status: "error"; message: string };
