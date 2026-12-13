/**
 * 训练任务的服务端查询层（只读）。
 * 约束：禁止嵌套 select，所有关联数据分步查询后在内存聚合。
 */
import type {
  Assignment,
  AssignmentItem,
  AssignmentRecipient,
  AssignmentRecipientSourceRow,
  AssignmentSection,
  AssignmentTarget,
  ClassRow,
  StudentSubmission,
} from "@yanpb/database-types";
import { PAGE_SIZE } from "@yanpb/shared-types";
import { createServerClient, createTrainingClient } from "@/lib/supabase/server";
import { toUserMessage } from "@/lib/errors";
import type { ManagedClass } from "./org-context";
import { loadSelectableClasses } from "./org-context";
import type { AssignmentSourceVersionRef } from "./payload";

export type Loaded<T> = { data: T } | { error: string };

export function percent(completed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((completed / total) * 100);
}

export type AssignmentListRow = {
  assignment: Assignment;
  classTargetCount: number;
  studentTargetCount: number;
  recipientCount: number;
  completedCount: number;
  itemCount: number;
  completionPercent: number;
};

export type AssignmentListFilter = {
  orgId: string;
  q?: string;
  status?: Assignment["status"];
  type?: Assignment["assignment_type"];
  page: number;
};

export type AssignmentListResult = {
  rows: AssignmentListRow[];
  total: number;
  page: number;
  pageSize: number;
};

export async function loadAssignmentsPage(
  filter: AssignmentListFilter,
): Promise<Loaded<AssignmentListResult>> {
  const training = await createTrainingClient();

  let query = training
    .from("assignments")
    .select("*", { count: "exact" })
    .eq("org_id", filter.orgId)
    .order("created_at", { ascending: false });

  if (filter.status) query = query.eq("status", filter.status);
  if (filter.type) query = query.eq("assignment_type", filter.type);
  if (filter.q) query = query.ilike("title", `%${filter.q}%`);

  const from = (filter.page - 1) * PAGE_SIZE;
  const { data: assignments, count, error } = await query.range(from, from + PAGE_SIZE - 1);
  if (error) return { error: toUserMessage(error) };

  const rows = assignments ?? [];
  const ids = rows.map((assignment) => assignment.id);
  if (ids.length === 0) {
    return { data: { rows: [], total: count ?? 0, page: filter.page, pageSize: PAGE_SIZE } };
  }

  const [targetsResult, recipientsResult, itemsResult] = await Promise.all([
    training
      .from("assignment_targets")
      .select("assignment_id, target_type")
      .in("assignment_id", ids),
    training.from("assignment_recipients").select("assignment_id, status").in("assignment_id", ids),
    training.from("assignment_items").select("assignment_id").in("assignment_id", ids),
  ]);

  const failure = targetsResult.error ?? recipientsResult.error ?? itemsResult.error;
  if (failure) return { error: toUserMessage(failure) };

  const classTargets = new Map<string, number>();
  const studentTargets = new Map<string, number>();
  for (const target of targetsResult.data ?? []) {
    const bucket = target.target_type === "class" ? classTargets : studentTargets;
    bucket.set(target.assignment_id, (bucket.get(target.assignment_id) ?? 0) + 1);
  }

  const recipients = new Map<string, number>();
  const completed = new Map<string, number>();
  for (const recipient of recipientsResult.data ?? []) {
    recipients.set(recipient.assignment_id, (recipients.get(recipient.assignment_id) ?? 0) + 1);
    if (recipient.status === "completed") {
      completed.set(recipient.assignment_id, (completed.get(recipient.assignment_id) ?? 0) + 1);
    }
  }

  const items = new Map<string, number>();
  for (const item of itemsResult.data ?? []) {
    items.set(item.assignment_id, (items.get(item.assignment_id) ?? 0) + 1);
  }

  return {
    data: {
      rows: rows.map((assignment) => {
        const recipientCount = recipients.get(assignment.id) ?? 0;
        const completedCount = completed.get(assignment.id) ?? 0;
        return {
          assignment,
          classTargetCount: classTargets.get(assignment.id) ?? 0,
          studentTargetCount: studentTargets.get(assignment.id) ?? 0,
          recipientCount,
          completedCount,
          itemCount: items.get(assignment.id) ?? 0,
          completionPercent: percent(completedCount, recipientCount),
        };
      }),
      total: count ?? 0,
      page: filter.page,
      pageSize: PAGE_SIZE,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 详情                                                                        */
/* -------------------------------------------------------------------------- */

export type AssignmentDetailData = {
  assignment: Assignment;
  targets: AssignmentTarget[];
  recipients: AssignmentRecipient[];
  recipientSources: AssignmentRecipientSourceRow[];
  sections: AssignmentSection[];
  items: AssignmentItem[];
  submissions: StudentSubmission[];
  classes: ClassRow[];
};

export async function loadAssignmentDetail(
  assignmentId: string,
): Promise<Loaded<AssignmentDetailData | null>> {
  const training = await createTrainingClient();

  const { data: assignment, error } = await training
    .from("assignments")
    .select("*")
    .eq("id", assignmentId)
    .maybeSingle();

  if (error) return { error: toUserMessage(error) };
  // RLS 会隐藏无权限任务；不泄露存在性，页面统一 404。
  if (!assignment) return { data: null };

  const [targetsResult, recipientsResult, sectionsResult, itemsResult, submissionsResult] =
    await Promise.all([
      training
        .from("assignment_targets")
        .select("*")
        .eq("assignment_id", assignmentId)
        .order("created_at"),
      training.from("assignment_recipients").select("*").eq("assignment_id", assignmentId),
      training
        .from("assignment_sections")
        .select("*")
        .eq("assignment_id", assignmentId)
        .order("sort_order"),
      training
        .from("assignment_items")
        .select("*")
        .eq("assignment_id", assignmentId)
        .order("sort_order"),
      training.from("student_submissions").select("*").eq("assignment_id", assignmentId),
    ]);

  const failure =
    targetsResult.error ??
    recipientsResult.error ??
    sectionsResult.error ??
    itemsResult.error ??
    submissionsResult.error;
  if (failure) return { error: toUserMessage(failure) };

  const recipients = recipientsResult.data ?? [];
  const recipientIds = recipients.map((recipient) => recipient.id);

  let recipientSources: AssignmentRecipientSourceRow[] = [];
  if (recipientIds.length > 0) {
    const { data: sources, error: sourcesError } = await training
      .from("assignment_recipient_sources")
      .select("*")
      .in("recipient_id", recipientIds);
    if (sourcesError) return { error: toUserMessage(sourcesError) };
    recipientSources = sources ?? [];
  }

  const classIdSet = new Set<string>();
  for (const target of targetsResult.data ?? [])
    if (target.class_id) classIdSet.add(target.class_id);
  for (const source of recipientSources) if (source.class_id) classIdSet.add(source.class_id);

  let classes: ClassRow[] = [];
  if (classIdSet.size > 0) {
    // classes 属于 public schema，必须用 public 客户端查询。
    const publicClient = await createServerClient();
    const { data: classRows, error: classesError } = await publicClient
      .from("classes")
      .select("*")
      .in("id", Array.from(classIdSet));
    if (classesError) return { error: toUserMessage(classesError) };
    classes = classRows ?? [];
  }

  return {
    data: {
      assignment,
      targets: targetsResult.data ?? [],
      recipients,
      recipientSources,
      sections: sectionsResult.data ?? [],
      items: itemsResult.data ?? [],
      submissions: submissionsResult.data ?? [],
      classes,
    },
  };
}

export type AssignmentStats = {
  recipientTotal: number;
  completed: number;
  pendingReview: number;
  overdue: number;
  inProgress: number;
  completionPercent: number;
};

export function summarizeAssignment(data: AssignmentDetailData): AssignmentStats {
  let completed = 0;
  let overdue = 0;
  let inProgress = 0;
  for (const recipient of data.recipients) {
    if (recipient.status === "completed") completed += 1;
    else if (recipient.status === "overdue") overdue += 1;
    else if (recipient.status === "in_progress") inProgress += 1;
  }
  const pendingReview = data.submissions.filter(
    (submission) => submission.status === "pending_review",
  ).length;

  return {
    recipientTotal: data.recipients.length,
    completed,
    pendingReview,
    overdue,
    inProgress,
    completionPercent: percent(completed, data.recipients.length),
  };
}

export type ClassCompletionRow = {
  classId: string;
  className: string;
  studentCount: number;
  completedCount: number;
  completionPercent: number;
};

/** 按班级完成率：assignment_recipient_sources（班级来源）+ assignment_recipients（状态）。 */
export function summarizeClassCompletion(data: AssignmentDetailData): ClassCompletionRow[] {
  const classNames = new Map(data.classes.map((classRow) => [classRow.id, classRow.name]));
  const recipientStatus = new Map(
    data.recipients.map((recipient) => [recipient.id, recipient.status]),
  );

  const perClass = new Map<string, { total: number; completed: number }>();
  for (const source of data.recipientSources) {
    if (source.source_type !== "class" || !source.class_id) continue;
    const status = recipientStatus.get(source.recipient_id);
    if (!status) continue;
    const bucket = perClass.get(source.class_id) ?? { total: 0, completed: 0 };
    bucket.total += 1;
    if (status === "completed") bucket.completed += 1;
    perClass.set(source.class_id, bucket);
  }

  return Array.from(perClass.entries())
    .map(([classId, bucket]) => ({
      classId,
      className: classNames.get(classId) ?? "已删除班级",
      studentCount: bucket.total,
      completedCount: bucket.completed,
      completionPercent: percent(bucket.completed, bucket.total),
    }))
    .sort((a, b) => a.className.localeCompare(b.className, "zh-CN"));
}

export type ItemStatRow = {
  item: AssignmentItem;
  submittedStudents: number;
  verifiedStudents: number;
  completionPercent: number;
};

/** 每道题的提交人数 / 完成人数（同一学生多次提交按人去重）。 */
export function summarizeItemStats(data: AssignmentDetailData): ItemStatRow[] {
  const submitted = new Map<string, Set<string>>();
  const verified = new Map<string, Set<string>>();

  for (const submission of data.submissions) {
    const submittedSet = submitted.get(submission.assignment_item_id) ?? new Set<string>();
    submittedSet.add(submission.student_id);
    submitted.set(submission.assignment_item_id, submittedSet);

    if (submission.status === "verified") {
      const verifiedSet = verified.get(submission.assignment_item_id) ?? new Set<string>();
      verifiedSet.add(submission.student_id);
      verified.set(submission.assignment_item_id, verifiedSet);
    }
  }

  return data.items.map((item) => {
    const submittedCount = submitted.get(item.id)?.size ?? 0;
    const verifiedCount = verified.get(item.id)?.size ?? 0;
    return {
      item,
      submittedStudents: submittedCount,
      verifiedStudents: verifiedCount,
      completionPercent: percent(verifiedCount, data.recipients.length),
    };
  });
}

export function sectionTitleMap(sections: AssignmentSection[]): Map<string, string> {
  return new Map(sections.map((section) => [section.id, section.title]));
}

/* -------------------------------------------------------------------------- */
/* 创建向导选项                                                                */
/* -------------------------------------------------------------------------- */

export type StudentOption = { id: string; displayName: string };

export type SourceVersionOption = {
  versionId: string;
  setId: string;
  setTitle: string;
  versionNo: number;
  titleSnapshot: string;
  publishedAt: string | null;
  itemCount: number;
};

export type AssignmentFormOptions = {
  classes: ManagedClass[];
  students: StudentOption[];
  sourceVersions: SourceVersionOption[];
};

export async function loadAssignmentFormOptions(
  orgId: string,
  requestedVersion?: string,
): Promise<Loaded<AssignmentFormOptions>> {
  const classes = await loadSelectableClasses(orgId);
  // class_members / profiles 属于 public schema。
  const publicClient = await createServerClient();

  // 班级学生（用于「指定学生」多选）：仅当前用户可管理班级内的学生。
  const classIds = classes.map(({ classRow }) => classRow.id);
  let students: StudentOption[] = [];
  if (classIds.length > 0) {
    const { data: members, error: membersError } = await publicClient
      .from("class_members")
      .select("user_id")
      .in("class_id", classIds)
      .eq("role", "student")
      .eq("status", "active");
    if (membersError) return { error: toUserMessage(membersError) };

    const userIds = Array.from(new Set((members ?? []).map((member) => member.user_id)));
    if (userIds.length > 0) {
      const { data: profiles, error: profilesError } = await publicClient
        .from("profiles")
        .select("id, display_name")
        .in("id", userIds);
      if (profilesError) return { error: toUserMessage(profilesError) };
      students = (profiles ?? [])
        .map((profile) => ({ id: profile.id, displayName: profile.display_name }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName, "zh-CN"));
    }
  }

  const options = await loadPublishedVersions(orgId, requestedVersion);
  if ("error" in options) return options;
  const sourceVersions = options.data;
  return { data: { classes, students, sourceVersions } };
}

export async function loadPublishedVersions(
  orgId: string,
  requestedVersion?: string,
): Promise<Loaded<SourceVersionOption[]>> {
  const training = await createTrainingClient();
  // 本机构已发布题单版本（来源下拉）。
  const { data: sets, error: setsError } = await training
    .from("training_sets")
    .select("id, title")
    .eq("org_id", orgId)
    .eq("status", "active")
    .order("updated_at", { ascending: false });
  if (setsError) return { error: toUserMessage(setsError) };

  const setTitles = new Map((sets ?? []).map((set) => [set.id, set.title]));
  let sourceVersions: SourceVersionOption[] = [];
  const setIds = Array.from(setTitles.keys());
  if (setIds.length > 0) {
    const { data: versions, error: versionsError } = await training
      .from("training_set_versions")
      .select("id, training_set_id, version_no, title_snapshot, published_at")
      .in("training_set_id", setIds)
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .limit(200);
    if (versionsError) return { error: toUserMessage(versionsError) };

    if (
      requestedVersion &&
      versions &&
      !versions.some((v) => v.id === requestedVersion) &&
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(requestedVersion)
    ) {
      const { data: extra, error } = await training
        .from("training_set_versions")
        .select("id, training_set_id, version_no, title_snapshot, published_at")
        .eq("id", requestedVersion)
        .eq("status", "published")
        .in("training_set_id", setIds)
        .maybeSingle();
      if (error) return { error: toUserMessage(error) };
      if (extra) versions.unshift(extra);
    }
    const versionIds = (versions ?? []).map((version) => version.id);
    const itemCounts = new Map<string, number>();
    if (versionIds.length > 0) {
      // Supabase caps a single result page. Count all visible items in stable order.
      const batchSize = 500;
      for (let offset = 0; ; offset += batchSize) {
        const { data: items, error: itemsError } = await training
          .from("training_set_items")
          .select("version_id")
          .in("version_id", versionIds)
          .order("id")
          .range(offset, offset + batchSize - 1);
        if (itemsError) return { error: toUserMessage(itemsError) };
        for (const item of items ?? []) collectionIncrement(itemCounts, item.version_id);
        if (!items || items.length < batchSize) break;
      }
    }

    // 只提供「已发布且含题目」的版本：DB RPC 要求任务至少有一道题，0 题版本无法发布。
    sourceVersions = (versions ?? [])
      .map((version) => ({
        versionId: version.id,
        setId: version.training_set_id,
        setTitle: setTitles.get(version.training_set_id) ?? "未命名题单",
        versionNo: version.version_no,
        titleSnapshot: version.title_snapshot,
        publishedAt: version.published_at,
        itemCount: itemCounts.get(version.id) ?? 0,
      }))
      .filter((version) => version.itemCount > 0);
  }

  return { data: sourceVersions };
}

function collectionIncrement(map: Map<string, number>, key: string) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

/**
 * 校验来源题单版本：必须属于当前机构且已发布。
 * sections/items 由 RPC `create_assignment` 在该版本内自行复制快照，前端不再重复映射。
 */
export async function loadSourceVersionRef(
  orgId: string,
  versionId: string,
): Promise<Loaded<AssignmentSourceVersionRef>> {
  const training = await createTrainingClient();

  const { data: version, error: versionError } = await training
    .from("training_set_versions")
    .select("*")
    .eq("id", versionId)
    .maybeSingle();
  if (versionError) return { error: toUserMessage(versionError) };
  if (!version) return { error: "来源题单版本不存在或已删除" };
  if (version.status !== "published") return { error: "只能选择已发布的题单版本" };

  const { data: set, error: setError } = await training
    .from("training_sets")
    .select("id, org_id, title")
    .eq("id", version.training_set_id)
    .eq("status", "active")
    .eq("org_id", orgId)
    .maybeSingle();
  if (setError) return { error: toUserMessage(setError) };
  if (!set) return { error: "来源题单已删除或不属于当前机构" };

  return {
    data: {
      set_id: set.id,
      version_id: version.id,
    },
  };
}
