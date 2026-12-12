/**
 * 学生端服务端数据访问层（RSC 专用）。
 *
 * 安全约束：
 * - 所有 `training` 查询都显式 `.eq("student_id", ...)`（RLS 为最终裁决，这里是双保险）。
 * - 禁止嵌套 select（手写 database-types 的 Relationships 为空），一律「先查 A 拿 id，再 .in() 查 B」。
 * - 不在此层做任何写操作；写操作见 `actions.ts`（RPC + Zod）。
 */

import type {
  Assignment,
  AssignmentItem,
  AssignmentRecipient,
  AssignmentSection,
  ClassMember,
  ClassRow,
  CoachReview,
  NotificationRow,
  Organization,
  OrganizationMember,
  Profile,
  StudentSubmission,
  StudentTaskProgress,
} from "@yanpb/database-types";
import { PAGE_SIZE } from "@yanpb/shared-types";
import { createServerClient } from "@/lib/supabase/server";
import { logServerError, toUserMessage } from "@/lib/errors";
import {
  addDays,
  effectiveRecipientStatus,
  lastMonthKeys,
  monthBounds,
  monthLabelFromKey,
  shanghaiDayKey,
  shanghaiMonthKey,
  startOfShanghaiWeek,
  type SubmissionStatusFilter,
  type TaskStatusFilter,
} from "./utils";

async function getTrainingClient() {
  const supabase = await createServerClient();
  return supabase.schema("training");
}

type TrainingClient = Awaited<ReturnType<typeof getTrainingClient>>;

function failure(scope: string, error: unknown): string {
  logServerError(scope, error);
  return toUserMessage(error);
}

/* ------------------------------ 批量查询助手 ------------------------------ */

/**
 * PostgREST 的 `.in()` 会把值拼进 URL；Chrome/网关通常限制 URL 长度（约 8KB）。
 * 因此把 id 列表切成每 100 个一批，避免学生任务较多时出现 414/400。
 */
const IN_CHUNK_SIZE = 100;

function chunkIds(ids: string[]): string[][] {
  const unique = Array.from(new Set(ids));
  const chunks: string[][] = [];
  for (let index = 0; index < unique.length; index += IN_CHUNK_SIZE) {
    chunks.push(unique.slice(index, index + IN_CHUNK_SIZE));
  }
  return chunks;
}

async function fetchAssignments(training: TrainingClient, ids: string[]): Promise<Map<string, Assignment>> {
  const map = new Map<string, Assignment>();
  for (const chunk of chunkIds(ids)) {
    const { data, error } = await training.from("assignments").select("*").in("id", chunk);
    if (error) {
      failure("student.assignments", error);
      continue;
    }
    for (const row of data ?? []) map.set(row.id, row);
  }
  return map;
}

async function fetchItems(training: TrainingClient, ids: string[]): Promise<Map<string, AssignmentItem>> {
  const map = new Map<string, AssignmentItem>();
  for (const chunk of chunkIds(ids)) {
    const { data, error } = await training.from("assignment_items").select("*").in("id", chunk);
    if (error) {
      failure("student.assignmentItems", error);
      continue;
    }
    for (const row of data ?? []) map.set(row.id, row);
  }
  return map;
}

async function fetchProgress(
  training: TrainingClient,
  userId: string,
  assignmentIds: string[],
): Promise<Map<string, StudentTaskProgress>> {
  const map = new Map<string, StudentTaskProgress>();
  for (const chunk of chunkIds(assignmentIds)) {
    const { data, error } = await training
      .from("student_task_progress")
      .select("*")
      .eq("student_id", userId)
      .in("assignment_id", chunk);
    if (error) {
      failure("student.progress", error);
      continue;
    }
    for (const row of data ?? []) map.set(row.assignment_id, row);
  }
  return map;
}

async function fetchReviews(training: TrainingClient, submissionIds: string[]): Promise<Map<string, CoachReview[]>> {
  const map = new Map<string, CoachReview[]>();
  for (const chunk of chunkIds(submissionIds)) {
    const { data, error } = await training
      .from("coach_reviews")
      .select("*")
      .in("submission_id", chunk)
      .order("created_at", { ascending: false });
    if (error) {
      failure("student.coachReviews", error);
      continue;
    }
    for (const review of data ?? []) {
      const list = map.get(review.submission_id) ?? [];
      list.push(review);
      map.set(review.submission_id, list);
    }
  }
  for (const list of map.values()) {
    list.sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime());
  }
  return map;
}

/* ------------------------------- 通知未读数 -------------------------------- */

export async function getUnreadNotificationCount(userId: string): Promise<number> {
  try {
    const training = await getTrainingClient();
    const { count, error } = await training
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .is("read_at", null);
    if (error) {
      failure("student.unreadNotifications", error);
      return 0;
    }
    return count ?? 0;
  } catch (error) {
    failure("student.unreadNotifications", error);
    return 0;
  }
}

/* --------------------------------- 任务列表 -------------------------------- */

export type TaskListItem = {
  recipient: AssignmentRecipient;
  assignment: Assignment;
  progress: StudentTaskProgress | null;
};

export type MyTasksResult = {
  items: TaskListItem[];
  total: number;
  page: number;
  error: string | null;
};

export async function getMyTasks(
  userId: string,
  filter: { status: TaskStatusFilter; page: number },
): Promise<MyTasksResult> {
  const training = await getTrainingClient();
  const page = Math.max(1, filter.page);
  const offset = (page - 1) * PAGE_SIZE;

  // 数据库没有定时任务把接收记录改成 overdue，因此「已逾期」需要按 assignment.due_at 推导：
  // 先取未完成的接收记录（有上限），再在内存里按截止时间过滤并分页。
  if (filter.status === "overdue") {
    const { data, error } = await training
      .from("assignment_recipients")
      .select("*")
      .eq("student_id", userId)
      .in("status", ["assigned", "in_progress", "overdue"])
      .order("assigned_at", { ascending: false })
      .limit(500);
    if (error) {
      return { items: [], total: 0, page, error: failure("student.myTasks.overdue", error) };
    }
    const rows = data ?? [];
    const assignmentIds = rows.map((row) => row.assignment_id);
    const [assignments, progress] = await Promise.all([
      fetchAssignments(training, assignmentIds),
      fetchProgress(training, userId, assignmentIds),
    ]);
    const now = new Date();
    const overdueItems: TaskListItem[] = rows.flatMap((recipient) => {
      const assignment = assignments.get(recipient.assignment_id);
      if (!assignment) return [];
      if (effectiveRecipientStatus(recipient, assignment, now) !== "overdue") return [];
      return [{ recipient, assignment, progress: progress.get(recipient.assignment_id) ?? null }];
    });
    return {
      items: overdueItems.slice(offset, offset + PAGE_SIZE),
      total: overdueItems.length,
      page,
      error: null,
    };
  }

  let query = training.from("assignment_recipients").select("*", { count: "exact" }).eq("student_id", userId);
  if (filter.status === "completed") {
    query = query.eq("status", "completed");
  } else if (filter.status === "in_progress") {
    query = query.in("status", ["assigned", "in_progress"]);
  }

  const { data: recipients, count, error } = await query
    .order("assigned_at", { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);

  if (error) {
    return { items: [], total: 0, page, error: failure("student.myTasks", error) };
  }

  const rows = recipients ?? [];
  const assignmentIds = rows.map((row) => row.assignment_id);
  const [assignments, progress] = await Promise.all([
    fetchAssignments(training, assignmentIds),
    fetchProgress(training, userId, assignmentIds),
  ]);

  const items: TaskListItem[] = rows.flatMap((recipient) => {
    const assignment = assignments.get(recipient.assignment_id);
    if (!assignment) return [];
    return [{ recipient, assignment, progress: progress.get(recipient.assignment_id) ?? null }];
  });

  return { items, total: count ?? items.length, page, error: null };
}

/* --------------------------------- 首页概览 -------------------------------- */

export type RecentReview = {
  review: CoachReview;
  submission: StudentSubmission | null;
  itemTitle: string | null;
  itemPlatform: string | null;
  assignmentId: string | null;
  assignmentTitle: string | null;
};

export type OverviewStats = {
  pending: number;
  dueThisWeek: number;
  completed: number;
  pendingReview: number;
};

export type StudentOverview = {
  stats: OverviewStats;
  upcoming: TaskListItem[];
  recentReviews: RecentReview[];
  error: string | null;
};

export async function getRecentReviews(userId: string, limit = 5): Promise<RecentReview[]> {
  const training = await getTrainingClient();
  const { data: submissions, error: submissionError } = await training
    .from("student_submissions")
    .select("*")
    .eq("student_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (submissionError) {
    failure("student.recentReviews.submissions", submissionError);
    return [];
  }
  if (!submissions || submissions.length === 0) return [];

  const submissionById = new Map(submissions.map((row) => [row.id, row]));
  const reviewMap = await fetchReviews(
    training,
    submissions.map((row) => row.id),
  );
  const reviews = Array.from(reviewMap.values())
    .flat()
    .sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime())
    .slice(0, limit);
  if (reviews.length === 0) return [];

  const relatedSubmissions = reviews.flatMap((review) => {
    const row = submissionById.get(review.submission_id);
    return row ? [row] : [];
  });
  const [items, assignments] = await Promise.all([
    fetchItems(
      training,
      relatedSubmissions.map((row) => row.assignment_item_id),
    ),
    fetchAssignments(
      training,
      relatedSubmissions.map((row) => row.assignment_id),
    ),
  ]);

  return reviews.flatMap((review) => {
    const submission = submissionById.get(review.submission_id) ?? null;
    const item = submission ? (items.get(submission.assignment_item_id) ?? null) : null;
    const assignment = submission ? (assignments.get(submission.assignment_id) ?? null) : null;
    return [
      {
        review,
        submission,
        itemTitle: item?.title_snapshot ?? null,
        itemPlatform: item?.platform_key_snapshot ?? null,
        assignmentId: assignment?.id ?? null,
        assignmentTitle: assignment?.title ?? null,
      },
    ];
  });
}

export async function getStudentOverview(userId: string): Promise<StudentOverview> {
  const training = await getTrainingClient();
  const now = new Date();
  const weekStart = startOfShanghaiWeek(now);
  const weekEnd = addDays(weekStart, 7);

  const [pendingResult, completedResult, pendingReviewResult, recipientsResult] = await Promise.all([
    training
      .from("assignment_recipients")
      .select("id", { count: "exact", head: true })
      .eq("student_id", userId)
      .in("status", ["assigned", "in_progress"]),
    training
      .from("assignment_recipients")
      .select("id", { count: "exact", head: true })
      .eq("student_id", userId)
      .eq("status", "completed"),
    training
      .from("student_submissions")
      .select("id", { count: "exact", head: true })
      .eq("student_id", userId)
      .eq("status", "pending_review"),
    training
      .from("assignment_recipients")
      .select("*")
      .eq("student_id", userId)
      .order("assigned_at", { ascending: false })
      .limit(200),
  ]);

  const errors: string[] = [];
  if (pendingResult.error) errors.push(failure("student.overview.pending", pendingResult.error));
  if (completedResult.error) errors.push(failure("student.overview.completed", completedResult.error));
  if (pendingReviewResult.error) errors.push(failure("student.overview.pendingReview", pendingReviewResult.error));
  if (recipientsResult.error) errors.push(failure("student.overview.recipients", recipientsResult.error));

  const recipients = recipientsResult.data ?? [];
  const assignmentIds = recipients.map((row) => row.assignment_id);
  const [assignments, progress] = await Promise.all([
    fetchAssignments(training, assignmentIds),
    fetchProgress(
      training,
      userId,
      recipients
        .filter((row) => row.status !== "completed" && row.status !== "exempt")
        .map((row) => row.assignment_id),
    ),
  ]);

  const openTasks: TaskListItem[] = recipients.flatMap((recipient) => {
    if (recipient.status === "completed" || recipient.status === "exempt") return [];
    const assignment = assignments.get(recipient.assignment_id);
    if (!assignment) return [];
    return [{ recipient, assignment, progress: progress.get(recipient.assignment_id) ?? null }];
  });

  const dueThisWeek = openTasks.filter((item) => {
    if (!item.assignment.due_at) return false;
    const due = new Date(item.assignment.due_at).getTime();
    return due >= weekStart.getTime() && due < weekEnd.getTime();
  }).length;

  const upcoming = [...openTasks]
    .sort((left, right) => {
      const leftDue = left.assignment.due_at ? new Date(left.assignment.due_at).getTime() : Number.MAX_SAFE_INTEGER;
      const rightDue = right.assignment.due_at ? new Date(right.assignment.due_at).getTime() : Number.MAX_SAFE_INTEGER;
      return leftDue - rightDue;
    })
    .slice(0, 5);

  const recentReviews = await getRecentReviews(userId, 5);

  return {
    stats: {
      pending: pendingResult.count ?? openTasks.length,
      dueThisWeek,
      completed: completedResult.count ?? 0,
      pendingReview: pendingReviewResult.count ?? 0,
    },
    upcoming,
    recentReviews,
    error: errors.length > 0 ? errors[0] ?? "数据加载失败" : null,
  };
}

/* --------------------------------- 任务详情 -------------------------------- */

export type TaskDetail = {
  recipient: AssignmentRecipient | null;
  assignment: Assignment | null;
  sections: AssignmentSection[];
  items: AssignmentItem[];
  submissionsByItem: Map<string, StudentSubmission[]>;
  reviewsBySubmission: Map<string, CoachReview[]>;
  progress: StudentTaskProgress | null;
  error: string | null;
};

export async function getTaskDetail(userId: string, assignmentId: string): Promise<TaskDetail> {
  const training = await getTrainingClient();

  const { data: recipient, error: recipientError } = await training
    .from("assignment_recipients")
    .select("*")
    .eq("assignment_id", assignmentId)
    .eq("student_id", userId)
    .maybeSingle();

  if (recipientError) {
    return {
      recipient: null,
      assignment: null,
      sections: [],
      items: [],
      submissionsByItem: new Map(),
      reviewsBySubmission: new Map(),
      progress: null,
      error: failure("student.taskDetail.recipient", recipientError),
    };
  }
  // 非接收人一律按 404 处理（不泄露任务是否存在）。
  if (!recipient) {
    return {
      recipient: null,
      assignment: null,
      sections: [],
      items: [],
      submissionsByItem: new Map(),
      reviewsBySubmission: new Map(),
      progress: null,
      error: null,
    };
  }

  const [assignmentResult, itemsResult, sectionsResult, submissionsResult, progressResult] = await Promise.all([
    training.from("assignments").select("*").eq("id", assignmentId).maybeSingle(),
    training.from("assignment_items").select("*").eq("assignment_id", assignmentId).order("sort_order", { ascending: true }),
    training
      .from("assignment_sections")
      .select("*")
      .eq("assignment_id", assignmentId)
      .order("sort_order", { ascending: true }),
    training
      .from("student_submissions")
      .select("*")
      .eq("student_id", userId)
      .eq("assignment_id", assignmentId)
      .order("created_at", { ascending: false }),
    training
      .from("student_task_progress")
      .select("*")
      .eq("student_id", userId)
      .eq("assignment_id", assignmentId)
      .maybeSingle(),
  ]);

  const errors: string[] = [];
  if (assignmentResult.error) errors.push(failure("student.taskDetail.assignment", assignmentResult.error));
  if (itemsResult.error) errors.push(failure("student.taskDetail.items", itemsResult.error));
  if (sectionsResult.error) errors.push(failure("student.taskDetail.sections", sectionsResult.error));
  if (submissionsResult.error) errors.push(failure("student.taskDetail.submissions", submissionsResult.error));
  if (progressResult.error) errors.push(failure("student.taskDetail.progress", progressResult.error));

  const submissions = submissionsResult.data ?? [];
  const submissionsByItem = new Map<string, StudentSubmission[]>();
  for (const submission of submissions) {
    const list = submissionsByItem.get(submission.assignment_item_id) ?? [];
    list.push(submission);
    submissionsByItem.set(submission.assignment_item_id, list);
  }

  const reviewsBySubmission = await fetchReviews(
    training,
    submissions.map((row) => row.id),
  );

  return {
    recipient,
    assignment: assignmentResult.data ?? null,
    sections: sectionsResult.data ?? [],
    items: itemsResult.data ?? [],
    submissionsByItem,
    reviewsBySubmission,
    progress: progressResult.data ?? null,
    error: errors.length > 0 ? errors[0] ?? "数据加载失败" : null,
  };
}

/** 某个任务上「我」的接收记录与任务标题（用于筛选提示）。 */
export async function getMyAssignmentBrief(
  userId: string,
  assignmentId: string,
): Promise<{ recipient: AssignmentRecipient | null; assignment: Assignment | null }> {
  const training = await getTrainingClient();
  const { data: recipient } = await training
    .from("assignment_recipients")
    .select("*")
    .eq("assignment_id", assignmentId)
    .eq("student_id", userId)
    .maybeSingle();
  if (!recipient) return { recipient: null, assignment: null };
  const { data: assignment } = await training.from("assignments").select("*").eq("id", assignmentId).maybeSingle();
  return { recipient, assignment: assignment ?? null };
}

/* -------------------------------- 我的提交 -------------------------------- */

export type SubmissionListItem = {
  submission: StudentSubmission;
  item: AssignmentItem | null;
  assignment: Assignment | null;
  latestReview: CoachReview | null;
};

export type MySubmissionsResult = {
  items: SubmissionListItem[];
  total: number;
  page: number;
  error: string | null;
};

export async function getMySubmissions(
  userId: string,
  filter: { status: SubmissionStatusFilter; taskId: string | null; page: number },
): Promise<MySubmissionsResult> {
  const training = await getTrainingClient();
  const page = Math.max(1, filter.page);
  const offset = (page - 1) * PAGE_SIZE;

  let query = training.from("student_submissions").select("*", { count: "exact" }).eq("student_id", userId);
  if (filter.status !== "all") query = query.eq("status", filter.status);
  if (filter.taskId) query = query.eq("assignment_id", filter.taskId);

  const { data: submissions, count, error } = await query
    .order("submitted_at", { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);

  if (error) {
    return { items: [], total: 0, page, error: failure("student.mySubmissions", error) };
  }

  const rows = submissions ?? [];
  const [items, assignments, reviews] = await Promise.all([
    fetchItems(
      training,
      rows.map((row) => row.assignment_item_id),
    ),
    fetchAssignments(
      training,
      rows.map((row) => row.assignment_id),
    ),
    fetchReviews(
      training,
      rows.map((row) => row.id),
    ),
  ]);

  const list: SubmissionListItem[] = rows.map((submission) => ({
    submission,
    item: items.get(submission.assignment_item_id) ?? null,
    assignment: assignments.get(submission.assignment_id) ?? null,
    latestReview: reviews.get(submission.id)?.[0] ?? null,
  }));

  return { items: list, total: count ?? list.length, page, error: null };
}

/* --------------------------------- 训练历史 -------------------------------- */

export type HistoryMonthPoint = {
  key: string;
  label: string;
  submissions: number;
  verified: number;
};

export type HistoryTaskStats = {
  total: number;
  completed: number;
  inProgress: number;
  overdue: number;
  exempt: number;
  completionRatio: number;
};

export type HistoryData = {
  months: HistoryMonthPoint[];
  submissionTotal: number;
  verifiedTotal: number;
  pendingTotal: number;
  taskStats: HistoryTaskStats;
  recentCompleted: Array<{ recipient: AssignmentRecipient; assignment: Assignment }>;
  error: string | null;
};

export async function getStudentHistory(userId: string): Promise<HistoryData> {
  const training = await getTrainingClient();
  const months = lastMonthKeys(6);
  const monthIndex = new Map(months.map((key, index) => [key, index]));
  const submissionCounts = months.map(() => 0);
  const verifiedCounts = months.map(() => 0);
  const errors: string[] = [];

  const [submissionsResult, submissionTotalResult, verifiedTotalResult, pendingTotalResult, recipientsResult] =
    await Promise.all([
      training
        .from("student_submissions")
        .select("id, status, submitted_at")
        .eq("student_id", userId)
        .order("submitted_at", { ascending: false })
        .limit(1000),
      training
        .from("student_submissions")
        .select("id", { count: "exact", head: true })
        .eq("student_id", userId),
      training
        .from("student_submissions")
        .select("id", { count: "exact", head: true })
        .eq("student_id", userId)
        .eq("status", "verified"),
      training
        .from("student_submissions")
        .select("id", { count: "exact", head: true })
        .eq("student_id", userId)
        .eq("status", "pending_review"),
      training
        .from("assignment_recipients")
        .select("*")
        .eq("student_id", userId)
        .order("assigned_at", { ascending: false })
        .limit(1000),
    ]);

  if (submissionsResult.error) errors.push(failure("student.history.submissions", submissionsResult.error));
  if (submissionTotalResult.error) errors.push(failure("student.history.total", submissionTotalResult.error));
  if (verifiedTotalResult.error) errors.push(failure("student.history.verified", verifiedTotalResult.error));
  if (pendingTotalResult.error) errors.push(failure("student.history.pending", pendingTotalResult.error));
  if (recipientsResult.error) errors.push(failure("student.history.recipients", recipientsResult.error));

  for (const submission of submissionsResult.data ?? []) {
    const index = monthIndex.get(shanghaiMonthKey(new Date(submission.submitted_at)));
    if (index === undefined) continue;
    submissionCounts[index] = (submissionCounts[index] ?? 0) + 1;
    if (submission.status === "verified") verifiedCounts[index] = (verifiedCounts[index] ?? 0) + 1;
  }

  const recipients = recipientsResult.data ?? [];
  const assignments = await fetchAssignments(
    training,
    recipients.map((row) => row.assignment_id),
  );
  const now = new Date();

  let completed = 0;
  let inProgress = 0;
  let overdue = 0;
  let exempt = 0;
  const completedTasks: Array<{ recipient: AssignmentRecipient; assignment: Assignment }> = [];

  for (const recipient of recipients) {
    const assignment = assignments.get(recipient.assignment_id) ?? null;
    if (recipient.status === "exempt") {
      exempt += 1;
      continue;
    }
    if (recipient.status === "completed") {
      completed += 1;
      if (assignment) completedTasks.push({ recipient, assignment });
      continue;
    }
    const effective = effectiveRecipientStatus(recipient, assignment, now);
    if (effective === "overdue") overdue += 1;
    else inProgress += 1;
  }

  completedTasks.sort((left, right) => {
    const leftAt = left.recipient.completed_at ? new Date(left.recipient.completed_at).getTime() : 0;
    const rightAt = right.recipient.completed_at ? new Date(right.recipient.completed_at).getTime() : 0;
    return rightAt - leftAt;
  });

  const totalTasks = recipients.length;
  const countedTasks = totalTasks - exempt;

  return {
    months: months.map((key, index) => ({
      key,
      label: monthLabelFromKey(key),
      submissions: submissionCounts[index] ?? 0,
      verified: verifiedCounts[index] ?? 0,
    })),
    submissionTotal: submissionTotalResult.count ?? 0,
    verifiedTotal: verifiedTotalResult.count ?? 0,
    pendingTotal: pendingTotalResult.count ?? 0,
    taskStats: {
      total: totalTasks,
      completed,
      inProgress,
      overdue,
      exempt,
      completionRatio: countedTasks > 0 ? completed / countedTasks : 0,
    },
    recentCompleted: completedTasks.slice(0, 5),
    error: errors.length > 0 ? errors[0] ?? "数据加载失败" : null,
  };
}

/* --------------------------------- 训练日历 -------------------------------- */

export type CalendarTaskMark = {
  assignmentId: string;
  title: string;
  assignmentType: Assignment["assignment_type"];
  done: boolean;
  itemsTotal: number;
  itemsAccepted: number;
};

export type CalendarData = {
  dueByDay: Map<string, CalendarTaskMark[]>;
  completedByDay: Map<string, CalendarTaskMark[]>;
  dueCount: number;
  completedCount: number;
  error: string | null;
};

export async function getMyCalendar(userId: string, year: number, month: number): Promise<CalendarData> {
  const training = await getTrainingClient();
  const { start, end } = monthBounds(year, month);
  const startTime = start.getTime();
  const endTime = end.getTime();

  const { data: recipients, error } = await training
    .from("assignment_recipients")
    .select("*")
    .eq("student_id", userId)
    .order("assigned_at", { ascending: false })
    .limit(1000);

  if (error) {
    return {
      dueByDay: new Map(),
      completedByDay: new Map(),
      dueCount: 0,
      completedCount: 0,
      error: failure("student.calendar", error),
    };
  }

  const rows = recipients ?? [];
  const assignmentIds = rows.map((row) => row.assignment_id);
  const [assignments, progress] = await Promise.all([
    fetchAssignments(training, assignmentIds),
    fetchProgress(training, userId, assignmentIds),
  ]);

  const dueByDay = new Map<string, CalendarTaskMark[]>();
  const completedByDay = new Map<string, CalendarTaskMark[]>();
  let dueCount = 0;
  let completedCount = 0;

  for (const recipient of rows) {
    const assignment = assignments.get(recipient.assignment_id);
    if (!assignment) continue;
    const done = recipient.status === "completed";
    const taskProgress = progress.get(assignment.id) ?? null;
    const mark: CalendarTaskMark = {
      assignmentId: assignment.id,
      title: assignment.title,
      assignmentType: assignment.assignment_type,
      done,
      itemsTotal: taskProgress?.items_total ?? 0,
      itemsAccepted: taskProgress?.items_accepted ?? 0,
    };

    if (assignment.due_at) {
      const due = new Date(assignment.due_at).getTime();
      if (due >= startTime && due < endTime) {
        const key = shanghaiDayKey(new Date(assignment.due_at));
        const list = dueByDay.get(key) ?? [];
        list.push(mark);
        dueByDay.set(key, list);
        dueCount += 1;
      }
    }

    if (recipient.completed_at) {
      const completedAt = new Date(recipient.completed_at).getTime();
      if (completedAt >= startTime && completedAt < endTime) {
        const key = shanghaiDayKey(new Date(recipient.completed_at));
        const list = completedByDay.get(key) ?? [];
        list.push({ ...mark, done: true });
        completedByDay.set(key, list);
        completedCount += 1;
      }
    }
  }

  return { dueByDay, completedByDay, dueCount, completedCount, error: null };
}

/* --------------------------------- 个人资料 -------------------------------- */

export type ProfileMembership = { org: Organization; role: OrganizationMember["role"] };
export type ProfileClass = {
  classRow: ClassRow;
  classRole: ClassMember["role"];
  orgName: string | null;
};

export type ProfilePageData = {
  profile: Profile | null;
  memberships: ProfileMembership[];
  classes: ProfileClass[];
  error: string | null;
};

export async function getProfilePageData(userId: string): Promise<ProfilePageData> {
  const supabase = await createServerClient();
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (profileError) {
    return { profile: null, memberships: [], classes: [], error: failure("student.profile", profileError) };
  }

  const { data: memberRows } = await supabase
    .from("organization_members")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "active");

  const orgIds = (memberRows ?? []).map((row) => row.org_id);
  const organizations: Organization[] =
    orgIds.length > 0 ? (await supabase.from("organizations").select("*").in("id", orgIds)).data ?? [] : [];
  const orgById = new Map(organizations.map((org) => [org.id, org]));

  const memberships: ProfileMembership[] = (memberRows ?? []).flatMap((member) => {
    const org = orgById.get(member.org_id);
    return org ? [{ org, role: member.role }] : [];
  });

  const { data: classMemberRows } = await supabase
    .from("class_members")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "active");
  const classIds = (classMemberRows ?? []).map((row) => row.class_id);
  const classRows: ClassRow[] =
    classIds.length > 0 ? (await supabase.from("classes").select("*").in("id", classIds)).data ?? [] : [];

  const allOrgIds = Array.from(new Set(classRows.map((row) => row.org_id)));
  const missingOrgIds = allOrgIds.filter((id) => !orgById.has(id));
  if (missingOrgIds.length > 0) {
    const extraOrgs = (await supabase.from("organizations").select("*").in("id", missingOrgIds)).data ?? [];
    for (const org of extraOrgs) orgById.set(org.id, org);
  }

  const classRoleById = new Map((classMemberRows ?? []).map((row) => [row.class_id, row.role]));
  const classes: ProfileClass[] = classRows.flatMap((classRow) => {
    const classRole = classRoleById.get(classRow.id);
    if (!classRole) return [];
    return [{ classRow, classRole, orgName: orgById.get(classRow.org_id)?.name ?? null }];
  });

  return { profile: profile ?? null, memberships, classes, error: null };
}

/* ---------------------------------- 通知 ---------------------------------- */

export type NotificationsResult = { rows: NotificationRow[]; error: string | null };

export async function getMyNotifications(userId: string, limit = 50): Promise<NotificationsResult> {
  const training = await getTrainingClient();
  const { data, error } = await training
    .from("notifications")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return { rows: [], error: failure("student.notifications", error) };
  return { rows: data ?? [], error: null };
}
