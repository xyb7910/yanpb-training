/**
 * 训练分析服务端查询层（只读）。
 * 约束：禁止嵌套 select，所有关联数据分步查询后在内存聚合；
 * 班级完成率优先读视图 `training.v_class_assignment_completion`，视图缺失/无权限时回退到分步聚合。
 *
 * 数据量保护：recipients / submissions / targets / profiles 均按 1000 行分页拉取，
 * 单次分析最多 10 页；任务列表最多 500 个（页面会展示「数据口径」说明）。
 */
import type {
  Assignment,
  AssignmentRecipient,
  AssignmentTarget,
  ClassRow,
  ProblemTagRow,
  StudentSubmission,
  TagRow,
} from "@yanpb/database-types";
import { createServerClient, createTrainingClient } from "@/lib/supabase/server";
import { toUserMessage } from "@/lib/errors";
import { buildTrendWindow, rangeStartDate, type AnalyticsRange } from "./range";

export type Loaded<T> = { data: T } | { error: string };

type TrainingClient = Awaited<ReturnType<typeof createTrainingClient>>;

const PAGE_SIZE = 1000;
const MAX_PAGES = 10;
const MAX_ASSIGNMENTS = 500;
const CHUNK_SIZE = 20;

export function percent(value: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((value / total) * 100);
}

/* -------------------------------------------------------------------------- */
/* 通用分页读取                                                                */
/* -------------------------------------------------------------------------- */

/** 按 assignment_id 分块 + 分页拉取接收人，避免 PostgREST 行数上限截断。 */
async function fetchRecipients(
  training: TrainingClient,
  assignmentIds: string[],
): Promise<Loaded<AssignmentRecipient[]>> {
  const rows: AssignmentRecipient[] = [];
  for (let start = 0; start < assignmentIds.length; start += CHUNK_SIZE) {
    const chunk = assignmentIds.slice(start, start + CHUNK_SIZE);
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const from = page * PAGE_SIZE;
      const { data, error } = await training
        .from("assignment_recipients")
        .select("*")
        .in("assignment_id", chunk)
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (error) return { error: toUserMessage(error) };
      const pageRows = data ?? [];
      rows.push(...pageRows);
      if (pageRows.length < PAGE_SIZE) break;
    }
  }
  return { data: rows };
}

type SubmissionSlice = Pick<
  StudentSubmission,
  "assignment_item_id" | "problem_id" | "student_id" | "status" | "submitted_at"
>;

/** 按 assignment_id 分块 + 分页拉取提交记录（时间范围内）。 */
async function fetchSubmissions(
  training: TrainingClient,
  assignmentIds: string[],
  since: Date | null,
): Promise<Loaded<SubmissionSlice[]>> {
  const rows: SubmissionSlice[] = [];
  for (let start = 0; start < assignmentIds.length; start += CHUNK_SIZE) {
    const chunk = assignmentIds.slice(start, start + CHUNK_SIZE);
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const from = page * PAGE_SIZE;
      let query = training
        .from("student_submissions")
        .select("assignment_item_id, problem_id, student_id, status, submitted_at")
        .in("assignment_id", chunk);
      if (since) query = query.gte("submitted_at", since.toISOString());
      const { data, error } = await query
        .order("submitted_at", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (error) return { error: toUserMessage(error) };
      const pageRows = data ?? [];
      rows.push(...pageRows);
      if (pageRows.length < PAGE_SIZE) break;
    }
  }
  return { data: rows };
}

/** 任务发布对象（班级目标），用于班级完成率回退聚合。 */
async function fetchTargets(
  training: TrainingClient,
  assignmentIds: string[],
): Promise<Loaded<AssignmentTarget[]>> {
  const rows: AssignmentTarget[] = [];
  for (let start = 0; start < assignmentIds.length; start += CHUNK_SIZE) {
    const chunk = assignmentIds.slice(start, start + CHUNK_SIZE);
    const { data, error } = await training
      .from("assignment_targets")
      .select("*")
      .in("assignment_id", chunk);
    if (error) return { error: toUserMessage(error) };
    rows.push(...(data ?? []));
  }
  return { data: rows };
}

/** profiles 属于 public schema；按 id 分块查询。 */
async function fetchDisplayNames(
  userIds: string[],
): Promise<Loaded<Map<string, string>>> {
  const names = new Map<string, string>();
  if (userIds.length === 0) return { data: names };
  const publicClient = await createServerClient();
  for (let start = 0; start < userIds.length; start += 100) {
    const chunk = userIds.slice(start, start + 100);
    const { data, error } = await publicClient.from("profiles").select("id, display_name").in("id", chunk);
    if (error) return { error: toUserMessage(error) };
    for (const profile of data ?? []) names.set(profile.id, profile.display_name);
  }
  return { data: names };
}

/* -------------------------------------------------------------------------- */
/* 基础数据集                                                                  */
/* -------------------------------------------------------------------------- */

export async function loadAnalyticsClasses(orgId: string): Promise<Loaded<ClassRow[]>> {
  const publicClient = await createServerClient();
  const { data, error } = await publicClient
    .from("classes")
    .select("*")
    .eq("org_id", orgId)
    .eq("status", "active")
    .order("name", { ascending: true });
  if (error) return { error: toUserMessage(error) };
  return { data: data ?? [] };
}

/** 分析口径内的训练任务（不含模拟赛：比赛与日常训练分开统计）。 */
async function loadScopedAssignments(
  training: TrainingClient,
  options: { orgId: string; classId?: string; since: Date | null },
): Promise<Loaded<Assignment[]>> {
  let query = training
    .from("assignments")
    .select("*")
    .eq("org_id", options.orgId)
    .neq("assignment_type", "contest")
    .in("status", ["published", "closed"]);

  if (options.since) query = query.gte("published_at", options.since.toISOString());

  const { data, error } = await query
    .order("published_at", { ascending: false })
    .limit(MAX_ASSIGNMENTS);
  if (error) return { error: toUserMessage(error) };
  let assignments = data ?? [];
  if (assignments.length === 0) return { data: [] };

  if (options.classId) {
    const targetResult = await fetchTargets(
      training,
      assignments.map((assignment) => assignment.id),
    );
    if ("error" in targetResult) return { error: targetResult.error };
    const allowed = new Set(
      targetResult.data
        .filter((target) => target.class_id === options.classId)
        .map((target) => target.assignment_id),
    );
    assignments = assignments.filter((assignment) => allowed.has(assignment.id));
  }

  return { data: assignments };
}

/* -------------------------------------------------------------------------- */
/* 结果类型                                                                    */
/* -------------------------------------------------------------------------- */

export type ClassCompletionItem = {
  classId: string;
  className: string;
  studentCount: number;
  completedCount: number;
  completionPercent: number;
};

export type KnowledgePointRow = {
  tagId: string;
  name: string;
  kind: string;
  total: number;
  accepted: number;
  completionPercent: number;
};

export type StudentCompletionRow = {
  studentId: string;
  displayName: string;
  total: number;
  completed: number;
  completionPercent: number;
};

export type TrendBucketRow = {
  label: string;
  total: number;
  completed: number;
  completionPercent: number;
};

export type AnalyticsSummary = {
  assignmentCount: number;
  recipientCount: number;
  completedCount: number;
  completionPercent: number;
  classCount: number;
};

export type AnalyticsData = {
  range: AnalyticsRange;
  classes: ClassRow[];
  summary: AnalyticsSummary;
  classCompletion: ClassCompletionItem[];
  classCompletionSource: "view" | "fallback";
  classCompletionError: string | null;
  knowledge: KnowledgePointRow[];
  students: { top: StudentCompletionRow[]; bottom: StudentCompletionRow[] };
  trend: { mode: "week" | "month"; buckets: TrendBucketRow[] };
  /** 数据口径/截断说明（展示在页面底部）。 */
  notes: string[];
};

/* -------------------------------------------------------------------------- */
/* 主加载函数                                                                  */
/* -------------------------------------------------------------------------- */

export async function loadAnalyticsData(options: {
  orgId: string;
  classId?: string;
  range: AnalyticsRange;
}): Promise<Loaded<AnalyticsData>> {
  const training = await createTrainingClient();
  const notes: string[] = [];

  const classesResult = await loadAnalyticsClasses(options.orgId);
  if ("error" in classesResult) return { error: classesResult.error };
  const classes = classesResult.data;
  const classNames = new Map(classes.map((classRow) => [classRow.id, classRow.name]));

  const since = rangeStartDate(options.range);
  const assignmentsResult = await loadScopedAssignments(training, {
    orgId: options.orgId,
    classId: options.classId,
    since,
  });
  if ("error" in assignmentsResult) return { error: assignmentsResult.error };
  const assignments = assignmentsResult.data;
  if (assignments.length >= MAX_ASSIGNMENTS) {
    notes.push(`任务较多，统计仅覆盖最近 ${MAX_ASSIGNMENTS} 个已发布任务。`);
  }
  const assignmentIds = assignments.map((assignment) => assignment.id);

  const recipientsResult = await fetchRecipients(training, assignmentIds);
  if ("error" in recipientsResult) return { error: recipientsResult.error };
  const recipients = recipientsResult.data;

  const completionResult = await loadClassCompletion(training, {
    assignments,
    recipients,
    classNames,
    classId: options.classId,
  });
  if ("error" in completionResult) return { error: completionResult.error };
  if (completionResult.source === "view" && completionResult.viewError) {
    notes.push(completionResult.viewError);
  }

  const knowledgeResult = await loadKnowledge(training, assignmentIds, since);
  if ("error" in knowledgeResult) return { error: knowledgeResult.error };
  if (knowledgeResult.notes.length > 0) notes.push(...knowledgeResult.notes);

  const studentsResult = await loadStudentCompletion(recipients);
  if ("error" in studentsResult) return { error: studentsResult.error };

  const trendResult = await loadTrend(training, {
    orgId: options.orgId,
    classId: options.classId,
    range: options.range,
  });
  if ("error" in trendResult) return { error: trendResult.error };

  const completedCount = recipients.filter((recipient) => recipient.status === "completed").length;

  return {
    data: {
      range: options.range,
      classes,
      summary: {
        assignmentCount: assignments.length,
        recipientCount: recipients.length,
        completedCount,
        completionPercent: percent(completedCount, recipients.length),
        classCount: completionResult.data.length,
      },
      classCompletion: completionResult.data,
      classCompletionSource: completionResult.source,
      classCompletionError: completionResult.viewError,
      knowledge: knowledgeResult.data,
      students: studentsResult.data,
      trend: trendResult.data,
      notes,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 班级完成率                                                                  */
/* -------------------------------------------------------------------------- */

async function loadClassCompletion(
  training: TrainingClient,
  options: {
    assignments: Assignment[];
    recipients: AssignmentRecipient[];
    classNames: Map<string, string>;
    classId?: string;
  },
): Promise<
  | { data: ClassCompletionItem[]; source: "view" | "fallback"; viewError: string | null }
  | { error: string }
> {
  const assignmentIds = options.assignments.map((assignment) => assignment.id);
  if (assignmentIds.length === 0) return { data: [], source: "view", viewError: null };

  const orgClassIds = Array.from(options.classNames.keys());
  if (orgClassIds.length === 0) return { data: [], source: "view", viewError: null };

  // 1) 优先使用视图：字段 class_id / class_name / assignment_id / student_count / completed_count。
  //    分页拉取，避免 PostgREST 默认行数上限截断聚合结果。
  type ClassCompletionViewRow = {
    class_id: string;
    class_name: string;
    assignment_id: string;
    student_count: number;
    completed_count: number;
  };
  const viewRows: ClassCompletionViewRow[] = [];
  let viewError: unknown = null;
  let viewTruncated = false;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    let viewQuery = training
      .from("v_class_assignment_completion")
      .select("*")
      .in("class_id", orgClassIds)
      .in("assignment_id", assignmentIds);
    if (options.classId) viewQuery = viewQuery.eq("class_id", options.classId);
    const from = page * PAGE_SIZE;
    const { data, error } = await viewQuery.order("class_id").range(from, from + PAGE_SIZE - 1);
    if (error) {
      viewError = error;
      break;
    }
    const pageRows = (data ?? []) as ClassCompletionViewRow[];
    viewRows.push(...pageRows);
    if (pageRows.length < PAGE_SIZE) break;
    if (page === MAX_PAGES - 1) viewTruncated = true;
  }

  if (!viewError) {
    const perClass = new Map<string, { className: string; total: number; completed: number }>();
    for (const row of viewRows) {
      const bucket = perClass.get(row.class_id) ?? {
        className: row.class_name ?? options.classNames.get(row.class_id) ?? "未命名班级",
        total: 0,
        completed: 0,
      };
      bucket.total += Number(row.student_count ?? 0);
      bucket.completed += Number(row.completed_count ?? 0);
      perClass.set(row.class_id, bucket);
    }
    return {
      data: toClassCompletionRows(perClass, options.classNames),
      source: "view",
      viewError: viewTruncated ? "班级完成率视图行数过多，结果已截断" : null,
    };
  }

  // 2) 回退：assignment_targets（班级）+ assignment_recipients（状态）分步聚合。
  const targetResult = await fetchTargets(training, assignmentIds);
  if ("error" in targetResult) return { error: targetResult.error };

  const assignmentClasses = new Map<string, Set<string>>();
  for (const target of targetResult.data) {
    if (!target.class_id) continue;
    if (options.classId && target.class_id !== options.classId) continue;
    const set = assignmentClasses.get(target.assignment_id) ?? new Set<string>();
    set.add(target.class_id);
    assignmentClasses.set(target.assignment_id, set);
  }

  const perClass = new Map<string, { className: string; total: number; completed: number }>();
  for (const recipient of options.recipients) {
    const classIds = assignmentClasses.get(recipient.assignment_id);
    if (!classIds) continue;
    for (const classId of classIds) {
      const bucket = perClass.get(classId) ?? {
        className: options.classNames.get(classId) ?? "未命名班级",
        total: 0,
        completed: 0,
      };
      bucket.total += 1;
      if (recipient.status === "completed") bucket.completed += 1;
      perClass.set(classId, bucket);
    }
  }

  return {
    data: toClassCompletionRows(perClass, options.classNames),
    source: "fallback",
    viewError: viewError ? toUserMessage(viewError) : "视图返回空数据",
  };
}

function toClassCompletionRows(
  perClass: Map<string, { className: string; total: number; completed: number }>,
  classNames: Map<string, string>,
): ClassCompletionItem[] {
  return Array.from(perClass.entries())
    .map(([classId, bucket]) => ({
      classId,
      className: classNames.get(classId) ?? bucket.className,
      studentCount: bucket.total,
      completedCount: bucket.completed,
      completionPercent: percent(bucket.completed, bucket.total),
    }))
    .sort((a, b) => a.className.localeCompare(b.className, "zh-CN"));
}

/* -------------------------------------------------------------------------- */
/* 知识点完成情况                                                              */
/* -------------------------------------------------------------------------- */

async function loadKnowledge(
  training: TrainingClient,
  assignmentIds: string[],
  since: Date | null,
): Promise<
  | { data: KnowledgePointRow[]; notes: string[] }
  | { error: string }
> {
  const notes: string[] = [];
  if (assignmentIds.length === 0) return { data: [], notes };

  const submissionsResult = await fetchSubmissions(training, assignmentIds, since);
  if ("error" in submissionsResult) return { error: submissionsResult.error };
  const submissions = submissionsResult.data;
  if (submissions.length === 0) return { data: [], notes };
  if (submissions.length >= PAGE_SIZE * MAX_PAGES) {
    notes.push("提交记录较多，知识点统计仅包含前 10000 条提交。");
  }

  const problemIds = Array.from(new Set(submissions.map((submission) => submission.problem_id)));
  if (problemIds.length === 0) return { data: [], notes };

  // problem_tags（多对多）+ tags（名称/类型）分步查询。
  const problemTagsResult = await fetchProblemTags(training, problemIds);
  if ("error" in problemTagsResult) return { error: problemTagsResult.error };
  const problemTags = problemTagsResult.data;
  if (problemTags.length === 0) return { data: [], notes };

  const tagsResult = await fetchTags(
    training,
    Array.from(new Set(problemTags.map((row) => row.tag_id))),
  );
  if ("error" in tagsResult) return { error: tagsResult.error };

  const tagsById = new Map(tagsResult.data.map((tag) => [tag.id, tag]));
  const problemTagIds = new Map<string, string[]>();
  for (const row of problemTags) {
    const list = problemTagIds.get(row.problem_id) ?? [];
    list.push(row.tag_id);
    problemTagIds.set(row.problem_id, list);
  }

  // 每知识点：完成题对（student+problem 去重）与其中已审核通过的比例。
  const totals = new Map<string, Set<string>>();
  const accepted = new Map<string, Set<string>>();
  for (const submission of submissions) {
    const tagIds = problemTagIds.get(submission.problem_id);
    if (!tagIds) continue;
    const pairKey = `${submission.student_id}:${submission.problem_id}`;
    for (const tagId of tagIds) {
      const totalSet = totals.get(tagId) ?? new Set<string>();
      totalSet.add(pairKey);
      totals.set(tagId, totalSet);
      if (submission.status === "verified") {
        const acceptedSet = accepted.get(tagId) ?? new Set<string>();
        acceptedSet.add(pairKey);
        accepted.set(tagId, acceptedSet);
      }
    }
  }

  const rows: KnowledgePointRow[] = Array.from(totals.entries())
    .map(([tagId, totalSet]) => {
      const tag = tagsById.get(tagId);
      const acceptedCount = accepted.get(tagId)?.size ?? 0;
      return {
        tagId,
        name: tag?.name ?? "未知知识点",
        kind: tag?.kind ?? "knowledge",
        total: totalSet.size,
        accepted: acceptedCount,
        completionPercent: percent(acceptedCount, totalSet.size),
      };
    })
    .sort((a, b) => b.total - a.total || b.completionPercent - a.completionPercent)
    .slice(0, 12);

  return { data: rows, notes };
}

async function fetchProblemTags(
  training: TrainingClient,
  problemIds: string[],
): Promise<Loaded<ProblemTagRow[]>> {
  const rows: ProblemTagRow[] = [];
  for (let start = 0; start < problemIds.length; start += 200) {
    const chunk = problemIds.slice(start, start + 200);
    const { data, error } = await training.from("problem_tags").select("*").in("problem_id", chunk);
    if (error) return { error: toUserMessage(error) };
    rows.push(...(data ?? []));
  }
  return { data: rows };
}

async function fetchTags(training: TrainingClient, tagIds: string[]): Promise<Loaded<TagRow[]>> {
  const rows: TagRow[] = [];
  for (let start = 0; start < tagIds.length; start += 200) {
    const chunk = tagIds.slice(start, start + 200);
    const { data, error } = await training.from("tags").select("*").in("id", chunk);
    if (error) return { error: toUserMessage(error) };
    rows.push(...(data ?? []));
  }
  return { data: rows };
}

/* -------------------------------------------------------------------------- */
/* 学生完成度 Top / Bottom                                                     */
/* -------------------------------------------------------------------------- */

async function loadStudentCompletion(
  recipients: AssignmentRecipient[],
): Promise<Loaded<{ top: StudentCompletionRow[]; bottom: StudentCompletionRow[] }>> {
  const perStudent = new Map<string, { total: number; completed: number }>();
  for (const recipient of recipients) {
    const bucket = perStudent.get(recipient.student_id) ?? { total: 0, completed: 0 };
    bucket.total += 1;
    if (recipient.status === "completed") bucket.completed += 1;
    perStudent.set(recipient.student_id, bucket);
  }

  if (perStudent.size === 0) return { data: { top: [], bottom: [] } };

  const namesResult = await fetchDisplayNames(Array.from(perStudent.keys()));
  if ("error" in namesResult) return { error: namesResult.error };
  const names = namesResult.data;

  const rows: StudentCompletionRow[] = Array.from(perStudent.entries())
    .map(([studentId, bucket]) => ({
      studentId,
      displayName: names.get(studentId) ?? "未知学生",
      total: bucket.total,
      completed: bucket.completed,
      completionPercent: percent(bucket.completed, bucket.total),
    }))
    .sort(
      (a, b) =>
        b.completionPercent - a.completionPercent ||
        b.completed - a.completed ||
        a.displayName.localeCompare(b.displayName, "zh-CN"),
    );

  // 学生较少时按中位数对半分，保证 Top / Bottom 不重叠。
  const half = Math.max(1, Math.ceil(rows.length / 2));
  const top = rows.slice(0, Math.min(10, half));
  const bottom = rows.slice(half).slice(0, 10).reverse();

  return { data: { top, bottom } };
}

/* -------------------------------------------------------------------------- */
/* 近期任务完成趋势                                                            */
/* -------------------------------------------------------------------------- */

async function loadTrend(
  training: TrainingClient,
  options: { orgId: string; classId?: string; range: AnalyticsRange },
): Promise<Loaded<{ mode: "week" | "month"; buckets: TrendBucketRow[] }>> {
  const trendWindow = buildTrendWindow(options.range);

  const assignmentsResult = await loadScopedAssignments(training, {
    orgId: options.orgId,
    classId: options.classId,
    since: trendWindow.since,
  });
  if ("error" in assignmentsResult) return { error: assignmentsResult.error };
  const assignments = assignmentsResult.data;

  const recipientsResult = await fetchRecipients(
    training,
    assignments.map((assignment) => assignment.id),
  );
  if ("error" in recipientsResult) return { error: recipientsResult.error };
  const recipients = recipientsResult.data;

  const recipientsByAssignment = new Map<string, { total: number; completed: number }>();
  for (const recipient of recipients) {
    const bucket = recipientsByAssignment.get(recipient.assignment_id) ?? { total: 0, completed: 0 };
    bucket.total += 1;
    if (recipient.status === "completed") bucket.completed += 1;
    recipientsByAssignment.set(recipient.assignment_id, bucket);
  }

  const buckets: TrendBucketRow[] = trendWindow.buckets.map((bucket) => {
    const startMs = bucket.start.getTime();
    const endMs = bucket.end.getTime();
    let total = 0;
    let completed = 0;
    for (const assignment of assignments) {
      const publishedAt = assignment.published_at ? new Date(assignment.published_at).getTime() : null;
      if (publishedAt === null || publishedAt < startMs || publishedAt >= endMs) continue;
      const bucketTotals = recipientsByAssignment.get(assignment.id);
      if (!bucketTotals) continue;
      total += bucketTotals.total;
      completed += bucketTotals.completed;
    }
    return {
      label: bucket.label,
      total,
      completed,
      completionPercent: percent(completed, total),
    };
  });

  return { data: { mode: trendWindow.mode, buckets } };
}
