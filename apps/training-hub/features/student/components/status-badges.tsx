import { Badge, type BadgeProps } from "@yanpb/ui";
import type { Assignment, AssignmentItem, AssignmentRecipient, CoachReview, StudentSubmission } from "@yanpb/database-types";
import {
  ASSIGNMENT_STATUS_LABELS,
  ASSIGNMENT_STATUS_VARIANTS,
  ASSIGNMENT_TYPE_LABELS,
  ITEM_TYPE_LABELS,
  ITEM_TYPE_VARIANTS,
  OJ_PLATFORM_LABELS,
  RECIPIENT_STATUS_LABELS,
  RECIPIENT_STATUS_VARIANTS,
  REVIEW_DECISION_LABELS,
  SELF_REPORTED_LABELS,
  SUBMISSION_STATUS_LABELS,
  SUBMISSION_STATUS_VARIANTS,
  type SelfReportedResult,
} from "@yanpb/shared-types";
import { effectiveRecipientStatus } from "../utils";

export function AssignmentTypeBadge({ type }: { type: Assignment["assignment_type"] }) {
  return <Badge variant="outline">{ASSIGNMENT_TYPE_LABELS[type]}</Badge>;
}

export function AssignmentStatusBadge({ status }: { status: Assignment["status"] }) {
  return <Badge variant={ASSIGNMENT_STATUS_VARIANTS[status]}>{ASSIGNMENT_STATUS_LABELS[status]}</Badge>;
}

export function RecipientStatusBadge({
  recipient,
  assignment,
}: {
  recipient: Pick<AssignmentRecipient, "status">;
  assignment: Pick<Assignment, "due_at"> | null;
}) {
  const status = effectiveRecipientStatus(recipient, assignment);
  return <Badge variant={RECIPIENT_STATUS_VARIANTS[status]}>{RECIPIENT_STATUS_LABELS[status]}</Badge>;
}

export function ItemTypeBadge({ itemType }: { itemType: AssignmentItem["item_type"] }) {
  return <Badge variant={ITEM_TYPE_VARIANTS[itemType]}>{ITEM_TYPE_LABELS[itemType]}</Badge>;
}

export function SubmissionStatusBadge({ status }: { status: StudentSubmission["status"] }) {
  return <Badge variant={SUBMISSION_STATUS_VARIANTS[status]}>{SUBMISSION_STATUS_LABELS[status]}</Badge>;
}

export function ReviewDecisionBadge({ decision }: { decision: CoachReview["decision"] }) {
  const variant: BadgeProps["variant"] =
    decision === "verified_accepted" ? "success" : decision === "verified_partial" ? "warning" : "destructive";
  return <Badge variant={variant}>{REVIEW_DECISION_LABELS[decision]}</Badge>;
}

export function platformLabel(platformKey: string): string {
  return OJ_PLATFORM_LABELS[platformKey] ?? platformKey;
}

export function selfReportedLabel(result: SelfReportedResult | StudentSubmission["self_reported_result"]): string {
  return SELF_REPORTED_LABELS[result];
}
