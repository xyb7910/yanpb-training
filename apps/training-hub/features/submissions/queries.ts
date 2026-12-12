/**
 * 提交审核队列的服务端查询层。禁止嵌套 select，全部关联数据分步查询。
 */
import type { AssignmentItem, CoachReview, StudentSubmission } from "@yanpb/database-types";
import { PAGE_SIZE, OJ_PLATFORM_LABELS } from "@yanpb/shared-types";
import { createServerClient, createTrainingClient } from "@/lib/supabase/server";
import { toUserMessage } from "@/lib/errors";
import { loadSelectableClasses } from "@/features/assignments/org-context";
import type { Loaded } from "@/features/assignments/queries";

export type ReviewHistoryEntry = CoachReview & { reviewerName: string };

export type SubmissionQueueItem = {
  submission: StudentSubmission;
  studentName: string;
  assignmentTitle: string;
  itemTitle: string;
  itemLabel: string;
  itemUrl: string;
  reviews: ReviewHistoryEntry[];
};

export type SubmissionQueueStats = {
  pending: number;
  reviewedToday: number;
  reviewedTotal: number;
  acceptedTotal: number;
  passRate: number | null;
};

export type SubmissionQueueFilterOptions = {
  assignments: Array<{ id: string; title: string }>;
  classes: Array<{ id: string; name: string }>;
};

export type SubmissionQueueData = {
  rows: SubmissionQueueItem[];
  total: number;
  page: number;
  pageSize: number;
  stats: SubmissionQueueStats;
  filterOptions: SubmissionQueueFilterOptions;
};

export type SubmissionQueueFilter = {
  orgId: string;
  reviewerId: string;
  status?: StudentSubmission["status"];
  assignmentId?: string;
  classId?: string;
  /** 学生姓名模糊搜索（先查 profiles，再过滤 student_id）。 */
  studentQuery?: string;
  page: number;
};

function startOfTodayShanghaiIso(): string {
  // 用 en-CA 得到 YYYY-MM-DD，再按 +08:00 解析为当天零点（上海无夏令时）。
  const shanghaiDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return new Date(`${shanghaiDate}T00:00:00+08:00`).toISOString();
}

export async function loadSubmissionQueue(
  filter: SubmissionQueueFilter,
): Promise<Loaded<SubmissionQueueData>> {
  const training = await createTrainingClient();
  const publicClient = await createServerClient();

  // 学生筛选：支持「班级过滤」与「学生姓名模糊搜索」，两者可叠加（取交集）。
  let scopedStudentIds: string[] | null = null;
  if (filter.classId) {
    const { data: members, error: membersError } = await publicClient
      .from("class_members")
      .select("user_id")
      .eq("class_id", filter.classId)
      .eq("role", "student")
      .eq("status", "active");
    if (membersError) return { error: toUserMessage(membersError) };
    scopedStudentIds = (members ?? []).map((member) => member.user_id);
  }
  if (filter.studentQuery) {
    const { data: matched, error: matchedError } = await publicClient
      .from("profiles")
      .select("id")
      .ilike("display_name", `%${filter.studentQuery}%`)
      .limit(200);
    if (matchedError) return { error: toUserMessage(matchedError) };
    const matchedIds = new Set((matched ?? []).map((profile) => profile.id));
    scopedStudentIds =
      scopedStudentIds === null
        ? Array.from(matchedIds)
        : scopedStudentIds.filter((studentId) => matchedIds.has(studentId));
  }

  let query = training
    .from("student_submissions")
    .select("*", { count: "exact" })
    .eq("org_id", filter.orgId)
    .order("submitted_at", { ascending: false });

  if (filter.status) query = query.eq("status", filter.status);
  if (filter.assignmentId) query = query.eq("assignment_id", filter.assignmentId);
  if (scopedStudentIds) {
    if (scopedStudentIds.length === 0) {
      // 筛选后没有学生：直接返回空列表，但仍返回统计卡。
      const stats = await loadSubmissionStats(filter.orgId, filter.reviewerId);
      if ("error" in stats) return stats;
      const options = await loadSubmissionFilterOptions(filter.orgId);
      if ("error" in options) return options;
      return {
        data: {
          rows: [],
          total: 0,
          page: filter.page,
          pageSize: PAGE_SIZE,
          stats: stats.data,
          filterOptions: options.data,
        },
      };
    }
    query = query.in("student_id", scopedStudentIds);
  }

  const from = (filter.page - 1) * PAGE_SIZE;
  const { data: submissions, count, error } = await query.range(from, from + PAGE_SIZE - 1);
  if (error) return { error: toUserMessage(error) };

  const rows = submissions ?? [];

  const [stats, options] = await Promise.all([
    loadSubmissionStats(filter.orgId, filter.reviewerId),
    loadSubmissionFilterOptions(filter.orgId),
  ]);
  if ("error" in stats) return stats;
  if ("error" in options) return options;

  if (rows.length === 0) {
    return {
      data: {
        rows: [],
        total: count ?? 0,
        page: filter.page,
        pageSize: PAGE_SIZE,
        stats: stats.data,
        filterOptions: options.data,
      },
    };
  }

  const submissionIds = rows.map((row) => row.id);
  const studentIds = Array.from(new Set(rows.map((row) => row.student_id)));
  const assignmentIds = Array.from(new Set(rows.map((row) => row.assignment_id)));
  const itemIds = Array.from(new Set(rows.map((row) => row.assignment_item_id)));

  const [studentsResult, assignmentsResult, itemsResult, reviewsResult] = await Promise.all([
    publicClient.from("profiles").select("id, display_name").in("id", studentIds),
    training.from("assignments").select("id, title").in("id", assignmentIds),
    training
      .from("assignment_items")
      .select("id, title_snapshot, platform_key_snapshot, external_id_snapshot, url_snapshot")
      .in("id", itemIds),
    training
      .from("coach_reviews")
      .select("*")
      .in("submission_id", submissionIds)
      .order("created_at", { ascending: false }),
  ]);

  const failure =
    studentsResult.error ?? assignmentsResult.error ?? itemsResult.error ?? reviewsResult.error;
  if (failure) return { error: toUserMessage(failure) };

  const reviews = reviewsResult.data ?? [];
  const reviewerIds = Array.from(new Set(reviews.map((review) => review.reviewer_id)));
  let reviewerNames = new Map<string, string>();
  if (reviewerIds.length > 0) {
    const { data: reviewers, error: reviewersError } = await publicClient
      .from("profiles")
      .select("id, display_name")
      .in("id", reviewerIds);
    if (reviewersError) return { error: toUserMessage(reviewersError) };
    reviewerNames = new Map((reviewers ?? []).map((profile) => [profile.id, profile.display_name]));
  }

  const studentNames = new Map(
    (studentsResult.data ?? []).map((profile) => [profile.id, profile.display_name]),
  );
  const assignmentTitles = new Map(
    (assignmentsResult.data ?? []).map((assignment) => [assignment.id, assignment.title]),
  );
  const items = new Map<
    string,
    Pick<
      AssignmentItem,
      "id" | "title_snapshot" | "platform_key_snapshot" | "external_id_snapshot" | "url_snapshot"
    >
  >((itemsResult.data ?? []).map((item) => [item.id, item]));

  const reviewsBySubmission = new Map<string, ReviewHistoryEntry[]>();
  for (const review of reviews) {
    const list = reviewsBySubmission.get(review.submission_id) ?? [];
    list.push({ ...review, reviewerName: reviewerNames.get(review.reviewer_id) ?? "未知审核人" });
    reviewsBySubmission.set(review.submission_id, list);
  }

  return {
    data: {
      rows: rows.map((submission) => {
        const item = items.get(submission.assignment_item_id);
        const platformLabel = item
          ? (OJ_PLATFORM_LABELS[item.platform_key_snapshot] ?? item.platform_key_snapshot)
          : "已删除题目";
        return {
          submission,
          studentName: studentNames.get(submission.student_id) ?? "未知学生",
          assignmentTitle: assignmentTitles.get(submission.assignment_id) ?? "已删除任务",
          itemTitle: item?.title_snapshot ?? "已删除题目",
          itemLabel: item ? `${platformLabel} · ${item.external_id_snapshot}` : "已删除题目",
          itemUrl: item?.url_snapshot ?? submission.submission_url,
          reviews: reviewsBySubmission.get(submission.id) ?? [],
        };
      }),
      total: count ?? 0,
      page: filter.page,
      pageSize: PAGE_SIZE,
      stats: stats.data,
      filterOptions: options.data,
    },
  };
}

async function loadSubmissionStats(
  orgId: string,
  reviewerId: string,
): Promise<Loaded<SubmissionQueueStats>> {
  const training = await createTrainingClient();
  const todayIso = startOfTodayShanghaiIso();

  const [pendingResult, todayResult, totalResult, acceptedResult] = await Promise.all([
    training
      .from("student_submissions")
      .select("id", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("status", "pending_review"),
    training
      .from("coach_reviews")
      .select("id", { count: "exact", head: true })
      .eq("reviewer_id", reviewerId)
      .gte("created_at", todayIso),
    training
      .from("coach_reviews")
      .select("id", { count: "exact", head: true })
      .eq("reviewer_id", reviewerId),
    training
      .from("coach_reviews")
      .select("id", { count: "exact", head: true })
      .eq("reviewer_id", reviewerId)
      .eq("decision", "verified_accepted"),
  ]);

  const failure =
    pendingResult.error ?? todayResult.error ?? totalResult.error ?? acceptedResult.error;
  if (failure) return { error: toUserMessage(failure) };

  const reviewedTotal = totalResult.count ?? 0;
  const acceptedTotal = acceptedResult.count ?? 0;

  return {
    data: {
      pending: pendingResult.count ?? 0,
      reviewedToday: todayResult.count ?? 0,
      reviewedTotal,
      acceptedTotal,
      passRate: reviewedTotal > 0 ? Math.round((acceptedTotal / reviewedTotal) * 100) : null,
    },
  };
}

async function loadSubmissionFilterOptions(
  orgId: string,
): Promise<Loaded<SubmissionQueueFilterOptions>> {
  const training = await createTrainingClient();
  const { data: assignments, error } = await training
    .from("assignments")
    .select("id, title")
    .eq("org_id", orgId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return { error: toUserMessage(error) };

  const classes = await loadSelectableClasses(orgId);
  return {
    data: {
      assignments: (assignments ?? []).map((assignment) => ({
        id: assignment.id,
        title: assignment.title,
      })),
      classes: classes.map(({ classRow }) => ({ id: classRow.id, name: classRow.name })),
    },
  };
}
