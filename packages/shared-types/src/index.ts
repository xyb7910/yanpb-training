export const PLATFORM_ROLES = ["platform_admin", "support"] as const;
export type PlatformRoleName = (typeof PLATFORM_ROLES)[number];

export const PLATFORM_ROLE_LABELS: Record<PlatformRoleName, string> = {
  platform_admin: "平台管理员",
  support: "平台支持",
};

export const ORG_ROLES = ["owner", "admin", "coach", "assistant", "student"] as const;
export type OrgRoleName = (typeof ORG_ROLES)[number];

export const ORG_ROLE_LABELS: Record<OrgRoleName, string> = {
  owner: "机构所有者",
  admin: "机构管理员",
  coach: "教练",
  assistant: "助教",
  student: "学生",
};

export const CLASS_ROLES = ["instructor", "assistant", "student"] as const;
export type ClassRoleName = (typeof CLASS_ROLES)[number];

export const CLASS_ROLE_LABELS: Record<ClassRoleName, string> = {
  instructor: "主讲教练",
  assistant: "助教",
  student: "学生",
};

export const ASSIGNMENT_TYPES = [
  "daily_training",
  "special_training",
  "intensive_training",
  "contest",
] as const;
export type AssignmentTypeName = (typeof ASSIGNMENT_TYPES)[number];

export const ASSIGNMENT_TYPE_LABELS: Record<AssignmentTypeName, string> = {
  daily_training: "日常训练",
  special_training: "专项训练",
  intensive_training: "集训",
  contest: "模拟赛",
};

export const ASSIGNMENT_TYPE_DESCRIPTIONS: Record<AssignmentTypeName, string> = {
  daily_training: "按日推进的日常练习任务",
  special_training: "围绕单一知识点/题型的专项突破",
  intensive_training: "考前或假期集中训练",
  contest: "有开始/结束时间与计分榜的模拟比赛",
};

export const ASSIGNMENT_STATUSES = ["draft", "published", "closed", "archived"] as const;
export type AssignmentStatusName = (typeof ASSIGNMENT_STATUSES)[number];

export const ASSIGNMENT_STATUS_LABELS: Record<AssignmentStatusName, string> = {
  draft: "草稿",
  published: "已发布",
  closed: "已结束",
  archived: "已归档",
};

export const ASSIGNMENT_STATUS_VARIANTS: Record<
  AssignmentStatusName,
  "default" | "secondary" | "success" | "warning" | "outline" | "destructive"
> = {
  draft: "secondary",
  published: "success",
  closed: "outline",
  archived: "outline",
};

export const VISIBILITIES = ["private", "team", "public"] as const;
export type VisibilityName = (typeof VISIBILITIES)[number];

export const VISIBILITY_LABELS: Record<VisibilityName, string> = {
  private: "仅自己",
  team: "机构内共享",
  public: "公开市场",
};

export const VISIBILITY_DESCRIPTIONS: Record<VisibilityName, string> = {
  private: "只有你本人可以查看和编辑",
  team: "本机构所有教练可以查看",
  public: "可提交公开市场上架审核",
};

export const VERSION_STATUSES = ["draft", "published", "archived"] as const;
export type VersionStatusName = (typeof VERSION_STATUSES)[number];

export const VERSION_STATUS_LABELS: Record<VersionStatusName, string> = {
  draft: "草稿",
  published: "已发布",
  archived: "已归档",
};

export const ITEM_TYPES = ["required", "optional", "challenge"] as const;
export type ItemTypeName = (typeof ITEM_TYPES)[number];

export const ITEM_TYPE_LABELS: Record<ItemTypeName, string> = {
  required: "必做",
  optional: "选做",
  challenge: "挑战",
};

export const ITEM_TYPE_VARIANTS: Record<
  ItemTypeName,
  "default" | "secondary" | "success" | "warning" | "outline" | "destructive"
> = {
  required: "default",
  optional: "secondary",
  challenge: "warning",
};

export const PUBLICATION_STATUSES = [
  "draft",
  "pending_review",
  "approved",
  "rejected",
  "withdrawn",
] as const;
export type PublicationStatusName = (typeof PUBLICATION_STATUSES)[number];

export const PUBLICATION_STATUS_LABELS: Record<PublicationStatusName, string> = {
  draft: "草稿",
  pending_review: "待审核",
  approved: "已上架",
  rejected: "已驳回",
  withdrawn: "已下架",
};

export const PUBLICATION_STATUS_VARIANTS: Record<
  PublicationStatusName,
  "default" | "secondary" | "success" | "warning" | "outline" | "destructive"
> = {
  draft: "secondary",
  pending_review: "warning",
  approved: "success",
  rejected: "destructive",
  withdrawn: "outline",
};

export const LICENSES = ["cc-by-nc-sa-4.0", "cc-by-4.0", "all-rights-reserved"] as const;
export type LicenseName = (typeof LICENSES)[number];

export const LICENSE_LABELS: Record<LicenseName, string> = {
  "cc-by-nc-sa-4.0": "CC BY-NC-SA 4.0（署名-非商业-相同方式共享）",
  "cc-by-4.0": "CC BY 4.0（署名）",
  "all-rights-reserved": "保留所有权利（仅授权复制使用）",
};

export const SELF_REPORTED_RESULTS = [
  "accepted",
  "partial",
  "wrong_answer",
  "not_submitted",
] as const;
export type SelfReportedResult = (typeof SELF_REPORTED_RESULTS)[number];

export const SELF_REPORTED_LABELS: Record<SelfReportedResult, string> = {
  accepted: "已通过（自报）",
  partial: "部分通过",
  wrong_answer: "未通过",
  not_submitted: "未提交",
};

export const SUBMISSION_STATUSES = ["pending_review", "verified", "rejected", "superseded"] as const;
export type SubmissionStatusName = (typeof SUBMISSION_STATUSES)[number];

export const SUBMISSION_STATUS_LABELS: Record<SubmissionStatusName, string> = {
  pending_review: "待审核",
  verified: "已验证",
  rejected: "未通过",
  superseded: "已被更新",
};

export const SUBMISSION_STATUS_VARIANTS: Record<
  SubmissionStatusName,
  "default" | "secondary" | "success" | "warning" | "outline" | "destructive"
> = {
  pending_review: "warning",
  verified: "success",
  rejected: "destructive",
  superseded: "outline",
};

export const REVIEW_DECISIONS = ["verified_accepted", "verified_partial", "rejected"] as const;
export type ReviewDecisionName = (typeof REVIEW_DECISIONS)[number];

export const REVIEW_DECISION_LABELS: Record<ReviewDecisionName, string> = {
  verified_accepted: "通过（AC 已核实）",
  verified_partial: "部分通过",
  rejected: "驳回",
};

export const RECIPIENT_STATUSES = [
  "assigned",
  "in_progress",
  "completed",
  "overdue",
  "exempt",
] as const;
export type RecipientStatusName = (typeof RECIPIENT_STATUSES)[number];

export const RECIPIENT_STATUS_LABELS: Record<RecipientStatusName, string> = {
  assigned: "待开始",
  in_progress: "进行中",
  completed: "已完成",
  overdue: "已逾期",
  exempt: "已豁免",
};

export const RECIPIENT_STATUS_VARIANTS: Record<
  RecipientStatusName,
  "default" | "secondary" | "success" | "warning" | "outline" | "destructive"
> = {
  assigned: "secondary",
  in_progress: "default",
  completed: "success",
  overdue: "destructive",
  exempt: "outline",
};

export const SCORING_MODES = ["ioi", "icpc", "custom"] as const;
export type ScoringModeName = (typeof SCORING_MODES)[number];

export const SCORING_MODE_LABELS: Record<ScoringModeName, string> = {
  ioi: "IOI 计分（按题目得分累计）",
  icpc: "ICPC 罚时（通过题数 + 罚时）",
  custom: "自定义成绩（教练确认）",
};

export const SCOREBOARD_VISIBILITIES = ["public", "participants", "coaches", "hidden"] as const;
export type ScoreboardVisibilityName = (typeof SCOREBOARD_VISIBILITIES)[number];

export const SCOREBOARD_VISIBILITY_LABELS: Record<ScoreboardVisibilityName, string> = {
  public: "公开可见",
  participants: "仅参赛学生可见",
  coaches: "仅教练可见",
  hidden: "隐藏榜单",
};

export const CONTEST_EVENT_TYPES = ["score", "penalty", "freeze", "confirm", "adjust"] as const;
export type ContestEventType = (typeof CONTEST_EVENT_TYPES)[number];

export const OJ_PLATFORM_KEYS = [
  "luogu",
  "codeforces",
  "atcoder",
  "csp",
  "noip",
  "gesp",
  "noi",
  "custom",
] as const;
export type OjPlatformKey = (typeof OJ_PLATFORM_KEYS)[number];

export const OJ_PLATFORM_LABELS: Record<string, string> = {
  luogu: "洛谷",
  codeforces: "Codeforces",
  atcoder: "AtCoder",
  csp: "CSP",
  noip: "NOIP",
  gesp: "GESP",
  noi: "NOI",
  custom: "自定义 OJ",
};

export const PAGE_SIZE = 20;
export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

export * from "./oj";
