/**
 * 模拟赛服务端查询层（只读）。
 * 约束：禁止嵌套 select，所有关联数据分步查询后在内存聚合；
 * 榜单优先读视图 `training.v_contest_scoreboard`，视图缺失/无权限时回退到提交聚合。
 */
import type {
  Assignment,
  AssignmentItem,
  AssignmentRecipient,
  AssignmentSection,
  ContestConfig,
  StudentSubmission,
} from "@yanpb/database-types";
import { PAGE_SIZE } from "@yanpb/shared-types";
import { createServerClient, createTrainingClient } from "@/lib/supabase/server";
import { toUserMessage } from "@/lib/errors";
import type { ManagedClass } from "./org-context";
import { loadContestClasses } from "./org-context";
import type { ContestItemPayload, ContestSectionPayload, ContestSourceSnapshot } from "./payload";

export type Loaded<T> = { data: T } | { error: string };

export function percent(value: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((value / total) * 100);
}

/* -------------------------------------------------------------------------- */
/* 列表                                                                        */
/* -------------------------------------------------------------------------- */

export type ContestListRow = {
  assignment: Assignment;
  config: ContestConfig | null;
  classTargetCount: number;
  recipientCount: number;
  itemCount: number;
};

export type ContestListFilter = {
  orgId: string;
  status?: Assignment["status"];
  page: number;
};

export type ContestListResult = {
  rows: ContestListRow[];
  total: number;
  page: number;
  pageSize: number;
};

export async function loadContestsPage(filter: ContestListFilter): Promise<Loaded<ContestListResult>> {
  const training = await createTrainingClient();

  let query = training
    .from("assignments")
    .select("*", { count: "exact" })
    .eq("org_id", filter.orgId)
    .eq("assignment_type", "contest")
    .order("created_at", { ascending: false });

  if (filter.status) query = query.eq("status", filter.status);

  const from = (filter.page - 1) * PAGE_SIZE;
  const { data: assignments, count, error } = await query.range(from, from + PAGE_SIZE - 1);
  if (error) return { error: toUserMessage(error) };

  const rows = assignments ?? [];
  const ids = rows.map((assignment) => assignment.id);
  if (ids.length === 0) {
    return { data: { rows: [], total: count ?? 0, page: filter.page, pageSize: PAGE_SIZE } };
  }

  const [configsResult, targetsResult, recipientsResult, itemsResult] = await Promise.all([
    training.from("contest_configs").select("*").in("assignment_id", ids),
    training.from("assignment_targets").select("assignment_id, target_type").in("assignment_id", ids),
    training.from("assignment_recipients").select("assignment_id").in("assignment_id", ids),
    training.from("assignment_items").select("assignment_id").in("assignment_id", ids),
  ]);

  const failure = configsResult.error ?? targetsResult.error ?? recipientsResult.error ?? itemsResult.error;
  if (failure) return { error: toUserMessage(failure) };

  const configs = new Map((configsResult.data ?? []).map((config) => [config.assignment_id, config]));
  const classTargets = new Map<string, number>();
  for (const target of targetsResult.data ?? []) {
    if (target.target_type !== "class") continue;
    classTargets.set(target.assignment_id, (classTargets.get(target.assignment_id) ?? 0) + 1);
  }
  const recipients = new Map<string, number>();
  for (const recipient of recipientsResult.data ?? []) {
    recipients.set(recipient.assignment_id, (recipients.get(recipient.assignment_id) ?? 0) + 1);
  }
  const items = new Map<string, number>();
  for (const item of itemsResult.data ?? []) {
    items.set(item.assignment_id, (items.get(item.assignment_id) ?? 0) + 1);
  }

  return {
    data: {
      rows: rows.map((assignment) => ({
        assignment,
        config: configs.get(assignment.id) ?? null,
        classTargetCount: classTargets.get(assignment.id) ?? 0,
        recipientCount: recipients.get(assignment.id) ?? 0,
        itemCount: items.get(assignment.id) ?? 0,
      })),
      total: count ?? 0,
      page: filter.page,
      pageSize: PAGE_SIZE,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 详情 / 工作台                                                               */
/* -------------------------------------------------------------------------- */

/** 暂定排行榜行（视图字段 + 回退聚合共用）。 */
export type ContestScoreRow = {
  studentId: string;
  displayName: string;
  totalScore: number;
  totalPenalty: number;
  solvedCount: number;
  lastEventAt: string | null;
};

export type ContestDetailData = {
  assignment: Assignment;
  config: ContestConfig | null;
  recipients: AssignmentRecipient[];
  sections: AssignmentSection[];
  items: AssignmentItem[];
  submissions: StudentSubmission[];
  /** student_id → display_name */
  studentNames: Map<string, string>;
  scoreboard: ContestScoreRow[];
  /** `view` = 读数据库视图；`fallback` = 视图不可用时的提交聚合。 */
  scoreboardSource: "view" | "fallback";
  scoreboardError: string | null;
  /** 最近一次冻结/解冻榜单的追加事件时间（无则 null）。 */
  lastFreezeAt: string | null;
};

const SUBMISSION_PAGE_LIMIT = 300;

export async function loadContestDetail(assignmentId: string): Promise<Loaded<ContestDetailData | null>> {
  const training = await createTrainingClient();

  const { data: assignment, error: assignmentError } = await training
    .from("assignments")
    .select("*")
    .eq("id", assignmentId)
    .maybeSingle();

  if (assignmentError) return { error: toUserMessage(assignmentError) };
  // RLS 隐藏无权限数据；非模拟赛任务统一 404，避免泄露。
  if (!assignment || assignment.assignment_type !== "contest") return { data: null };

  const [configResult, recipientsResult, sectionsResult, itemsResult, submissionsResult] = await Promise.all([
    training.from("contest_configs").select("*").eq("assignment_id", assignmentId).maybeSingle(),
    training.from("assignment_recipients").select("*").eq("assignment_id", assignmentId),
    training.from("assignment_sections").select("*").eq("assignment_id", assignmentId).order("sort_order"),
    training.from("assignment_items").select("*").eq("assignment_id", assignmentId).order("sort_order"),
    training
      .from("student_submissions")
      .select("*")
      .eq("assignment_id", assignmentId)
      .order("submitted_at", { ascending: false })
      .limit(SUBMISSION_PAGE_LIMIT),
  ]);

  const failure =
    configResult.error ??
    recipientsResult.error ??
    sectionsResult.error ??
    itemsResult.error ??
    submissionsResult.error;
  if (failure) return { error: toUserMessage(failure) };

  const recipients = recipientsResult.data ?? [];
  const items = itemsResult.data ?? [];
  const submissions = submissionsResult.data ?? [];

  // 学生展示名（public schema，分步查询后合并）。
  const studentIds = Array.from(
    new Set([...recipients.map((recipient) => recipient.student_id), ...submissions.map((submission) => submission.student_id)]),
  );
  const studentNames = new Map<string, string>();
  if (studentIds.length > 0) {
    const publicClient = await createServerClient();
    const { data: profiles, error: profilesError } = await publicClient
      .from("profiles")
      .select("id, display_name")
      .in("id", studentIds);
    if (profilesError) return { error: toUserMessage(profilesError) };
    for (const profile of profiles ?? []) studentNames.set(profile.id, profile.display_name);
  }

  // 排行榜：优先视图；失败则回退到提交聚合（并明确告知教练）。
  const scoreboardResult = await loadScoreboard(training, assignmentId, recipients, items, submissions, studentNames);

  const { data: freezeEvents, error: freezeError } = await training
    .from("contest_score_events")
    .select("created_at")
    .eq("assignment_id", assignmentId)
    .eq("event_type", "freeze")
    .order("created_at", { ascending: false })
    .limit(1);

  const lastFreezeAt = freezeError ? null : freezeEvents?.[0]?.created_at ?? null;

  return {
    data: {
      assignment,
      config: configResult.data ?? null,
      recipients,
      sections: sectionsResult.data ?? [],
      items,
      submissions,
      studentNames,
      scoreboard: scoreboardResult.rows,
      scoreboardSource: scoreboardResult.source,
      scoreboardError: scoreboardResult.error,
      lastFreezeAt,
    },
  };
}

type TrainingClient = Awaited<ReturnType<typeof createTrainingClient>>;

async function loadScoreboard(
  training: TrainingClient,
  assignmentId: string,
  recipients: AssignmentRecipient[],
  items: AssignmentItem[],
  submissions: StudentSubmission[],
  studentNames: Map<string, string>,
): Promise<{ rows: ContestScoreRow[]; source: "view" | "fallback"; error: string | null }> {
  const { data: viewRows, error: viewError } = await training
    .from("v_contest_scoreboard")
    .select("*")
    .eq("assignment_id", assignmentId)
    .order("total_score", { ascending: false });

  if (!viewError && viewRows) {
    return {
      rows: viewRows.map((row) => ({
        studentId: row.student_id,
        displayName: row.display_name ?? studentNames.get(row.student_id) ?? "未知学生",
        totalScore: Number(row.total_score ?? 0),
        totalPenalty: Number(row.total_penalty ?? 0),
        solvedCount: Number(row.solved_count ?? 0),
        lastEventAt: row.last_event_at,
      })),
      source: "view",
      error: null,
    };
  }

  // 回退：按已审核提交聚合（views 尚未迁移时仍可给教练一个参考榜单）。
  const itemPoints = new Map(items.map((item) => [item.id, Number(item.points ?? 0)]));
  const perStudent = new Map<
    string,
    { solvedItems: Set<string>; score: number; lastEventAt: string | null }
  >();

  for (const submission of submissions) {
    if (submission.status !== "verified") continue;
    const bucket =
      perStudent.get(submission.student_id) ??
      ({ solvedItems: new Set<string>(), score: 0, lastEventAt: null } as {
        solvedItems: Set<string>;
        score: number;
        lastEventAt: string | null;
      });
    if (!bucket.solvedItems.has(submission.assignment_item_id)) {
      bucket.solvedItems.add(submission.assignment_item_id);
      bucket.score += itemPoints.get(submission.assignment_item_id) ?? 0;
    }
    if (!bucket.lastEventAt || new Date(submission.submitted_at).getTime() > new Date(bucket.lastEventAt).getTime()) {
      bucket.lastEventAt = submission.submitted_at;
    }
    perStudent.set(submission.student_id, bucket);
  }

  const rows: ContestScoreRow[] = recipients.map((recipient) => {
    const bucket = perStudent.get(recipient.student_id);
    return {
      studentId: recipient.student_id,
      displayName: studentNames.get(recipient.student_id) ?? "未知学生",
      totalScore: bucket?.score ?? 0,
      totalPenalty: 0,
      solvedCount: bucket?.solvedItems.size ?? 0,
      lastEventAt: bucket?.lastEventAt ?? null,
    };
  });

  // 直接指定学生但缺接收记录时，也把有提交的学生补进榜单。
  for (const [studentId, bucket] of perStudent) {
    if (rows.some((row) => row.studentId === studentId)) continue;
    rows.push({
      studentId,
      displayName: studentNames.get(studentId) ?? "未知学生",
      totalScore: bucket.score,
      totalPenalty: 0,
      solvedCount: bucket.solvedItems.size,
      lastEventAt: bucket.lastEventAt,
    });
  }

  rows.sort((a, b) => b.totalScore - a.totalScore || a.totalPenalty - b.totalPenalty);
  return {
    rows,
    source: "fallback",
    error: viewError ? toUserMessage(viewError) : "榜单视图返回空数据，已回退到提交聚合",
  };
}

/* -------------------------------------------------------------------------- */
/* 复盘统计                                                                    */
/* -------------------------------------------------------------------------- */

export type ContestItemStatRow = {
  item: AssignmentItem;
  submittedStudents: number;
  verifiedStudents: number;
  verifyPercent: number;
};

/** 每题提交人数 / 通过人数（同一学生多次提交按人去重）。 */
export function summarizeContestItems(data: ContestDetailData): ContestItemStatRow[] {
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

  const total = Math.max(1, data.recipients.length);
  return data.items.map((item) => {
    const submittedStudents = submitted.get(item.id)?.size ?? 0;
    const verifiedStudents = verified.get(item.id)?.size ?? 0;
    return {
      item,
      submittedStudents,
      verifiedStudents,
      verifyPercent: percent(verifiedStudents, total),
    };
  });
}

export type ScoreDistributionBucket = { label: string; value: number };

/** 学生得分分布（相对榜首得分的区间；榜首缺省时为空）。 */
export function buildScoreDistribution(rows: ContestScoreRow[]): ScoreDistributionBucket[] {
  if (rows.length === 0) return [];
  const topScore = Math.max(...rows.map((row) => row.totalScore), 0);
  if (topScore <= 0) {
    return [{ label: "0 分", value: rows.length }];
  }
  const buckets: ScoreDistributionBucket[] = [
    { label: "0 分", value: 0 },
    { label: "1%–25%", value: 0 },
    { label: "26%–50%", value: 0 },
    { label: "51%–75%", value: 0 },
    { label: "76%–100%", value: 0 },
  ];
  for (const row of rows) {
    const ratio = row.totalScore / topScore;
    const index = row.totalScore <= 0 ? 0 : ratio <= 0.25 ? 1 : ratio <= 0.5 ? 2 : ratio <= 0.75 ? 3 : 4;
    buckets[index].value += 1;
  }
  return buckets;
}

/** 参赛状态分布（用于工作台概览）。 */
export function countRecipientStatus(recipients: AssignmentRecipient[]) {
  const counts = { assigned: 0, in_progress: 0, completed: 0, overdue: 0, exempt: 0 };
  for (const recipient of recipients) counts[recipient.status] += 1;
  return counts;
}

/* -------------------------------------------------------------------------- */
/* 创建向导选项                                                                */
/* -------------------------------------------------------------------------- */

export type ContestSourceVersionOption = {
  versionId: string;
  setId: string;
  setTitle: string;
  versionNo: number;
  titleSnapshot: string;
  publishedAt: string | null;
  itemCount: number;
};

export type ContestFormOptions = {
  classes: ManagedClass[];
  sourceVersions: ContestSourceVersionOption[];
};

export async function loadContestFormOptions(orgId: string): Promise<Loaded<ContestFormOptions>> {
  const classes = await loadContestClasses(orgId);
  const training = await createTrainingClient();

  // 本机构已发布题单版本（模拟赛必须基于已发布版本快照）。
  const { data: sets, error: setsError } = await training
    .from("training_sets")
    .select("id, title")
    .eq("org_id", orgId)
    .eq("status", "active")
    .order("updated_at", { ascending: false });
  if (setsError) return { error: toUserMessage(setsError) };

  const setTitles = new Map((sets ?? []).map((set) => [set.id, set.title]));
  const setIds = Array.from(setTitles.keys());

  let sourceVersions: ContestSourceVersionOption[] = [];
  if (setIds.length > 0) {
    const { data: versions, error: versionsError } = await training
      .from("training_set_versions")
      .select("id, training_set_id, version_no, title_snapshot, published_at")
      .in("training_set_id", setIds)
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .limit(200);
    if (versionsError) return { error: toUserMessage(versionsError) };

    const versionIds = (versions ?? []).map((version) => version.id);
    const itemCounts = new Map<string, number>();
    if (versionIds.length > 0) {
      const { data: items, error: itemsError } = await training
        .from("training_set_items")
        .select("version_id")
        .in("version_id", versionIds);
      if (itemsError) return { error: toUserMessage(itemsError) };
      for (const item of items ?? []) {
        itemCounts.set(item.version_id, (itemCounts.get(item.version_id) ?? 0) + 1);
      }
    }

    sourceVersions = (versions ?? []).map((version) => ({
      versionId: version.id,
      setId: version.training_set_id,
      setTitle: setTitles.get(version.training_set_id) ?? "未命名题单",
      versionNo: version.version_no,
      titleSnapshot: version.title_snapshot,
      publishedAt: version.published_at,
      itemCount: itemCounts.get(version.id) ?? 0,
    }));
  }

  return { data: { classes, sourceVersions } };
}

/**
 * 读取来源题单已发布版本的 sections/items，映射为 create_assignment payload。
 * 必须校验「版本 → 题单 → 当前机构」，防止跨机构引用。
 */
export async function loadContestSourceSnapshot(
  orgId: string,
  versionId: string,
): Promise<Loaded<ContestSourceSnapshot>> {
  const training = await createTrainingClient();

  const { data: version, error: versionError } = await training
    .from("training_set_versions")
    .select("*")
    .eq("id", versionId)
    .maybeSingle();
  if (versionError) return { error: toUserMessage(versionError) };
  if (!version) return { error: "来源题单版本不存在或已删除" };
  if (version.status !== "published") return { error: "只能基于已发布的题单版本创建模拟赛" };

  const { data: set, error: setError } = await training
    .from("training_sets")
    .select("id, org_id, title")
    .eq("id", version.training_set_id)
    .eq("org_id", orgId)
    .maybeSingle();
  if (setError) return { error: toUserMessage(setError) };
  if (!set) return { error: "来源题单不属于当前机构" };

  const [sectionsResult, itemsResult] = await Promise.all([
    training.from("training_set_sections").select("*").eq("version_id", versionId).order("sort_order"),
    training.from("training_set_items").select("*").eq("version_id", versionId).order("sort_order"),
  ]);
  const failure = sectionsResult.error ?? itemsResult.error;
  if (failure) return { error: toUserMessage(failure) };

  const sectionRows = sectionsResult.data ?? [];
  const sectionTitles = new Map(sectionRows.map((section) => [section.id, section.title]));

  const sections: ContestSectionPayload[] = sectionRows.map((section) => ({
    title: section.title,
    sort_order: section.sort_order,
  }));
  // DB RPC 用 section_title 匹配分组（0207_rpc_create_assignment.sql）。
  const items: ContestItemPayload[] = (itemsResult.data ?? []).map((item) => ({
    problem_id: item.problem_id,
    item_type: item.item_type,
    sort_order: item.sort_order,
    ...(item.section_id !== null && sectionTitles.has(item.section_id)
      ? { section_title: sectionTitles.get(item.section_id) }
      : {}),
  }));

  if (items.length === 0) {
    return { error: "来源题单版本没有题目，无法创建模拟赛" };
  }

  return {
    data: {
      set_id: set.id,
      version_id: version.id,
      set_title: set.title,
      version_no: version.version_no,
      sections,
      items,
    },
  };
}
