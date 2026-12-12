import type { CoachReview, StudentSubmission } from "@yanpb/database-types";

type Submission = Pick<StudentSubmission, "id" | "status">;
type Review = Pick<CoachReview, "decision">;

// Queries return newest first. A verified partial contributes to DB progress
// but only an explicit verified_accepted decision indicates AC.
export function itemState(rows: Submission[], reviews: ReadonlyMap<string, Review[]>) {
  if (!rows.length) return "未登记";
  if (rows.some((s) => reviews.get(s.id)?.[0]?.decision === "verified_accepted")) return "已通过";
  if (rows.some((s) => s.status === "pending_review")) return "待审核";
  if (rows.some((s) => reviews.get(s.id)?.[0]?.decision === "verified_partial")) return "部分得分";
  if (rows.some((s) => s.status === "verified")) return "已验证";
  return "需重交";
}
