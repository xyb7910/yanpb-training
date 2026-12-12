import { ExternalLink } from "lucide-react";
import { Alert, Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@yanpb/ui";
import type { AssignmentItem, CoachReview, StudentSubmission } from "@yanpb/database-types";
import { formatDateTime } from "@/lib/format";
import type { SubmissionAvailability } from "../utils";
import { RegisterSubmissionForm } from "./register-submission-form";
import {
  ItemTypeBadge,
  ReviewDecisionBadge,
  SubmissionStatusBadge,
  platformLabel,
  selfReportedLabel,
} from "./status-badges";

export type TaskItemCardProps = {
  assignmentId: string;
  item: AssignmentItem;
  index: number;
  submissions: StudentSubmission[];
  reviewsBySubmission: Map<string, CoachReview[]>;
  availability: SubmissionAvailability;
};

/** 任务详情中的单题卡片：题目快照 + 我的提交 + 登记表单 + 只读审核反馈。 */
export function TaskItemCard({
  assignmentId,
  item,
  index,
  submissions,
  reviewsBySubmission,
  availability,
}: TaskItemCardProps) {
  return (
    <Card id={`problem-${item.id}`} className="scroll-mt-20 target:border-primary">
      <CardHeader className="gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted-foreground tabular-nums">第 {index} 题</span>
            <ItemTypeBadge itemType={item.item_type} />
            <Badge variant="outline">{platformLabel(item.platform_key_snapshot)}</Badge>
            {item.difficulty_snapshot ? (
              <Badge variant="secondary">{item.difficulty_snapshot}</Badge>
            ) : null}
          </div>
          <CardTitle className="text-base">{item.title_snapshot}</CardTitle>
          <p className="text-xs text-muted-foreground">
            {platformLabel(item.platform_key_snapshot)} · 原题编号 {item.external_id_snapshot}
          </p>
        </div>
        <Button size="sm" variant="outline" asChild>
          <a href={item.url_snapshot} target="_blank" rel="noreferrer noopener">
            去 OJ 做题
            <ExternalLink className="size-3.5" />
          </a>
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">
            我的提交记录（{submissions.length}）
          </p>
          {submissions.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              还没有登记提交。完成题目后，把 OJ 提交记录链接登记到下方表单。
            </p>
          ) : (
            submissions.map((submission) => {
              const reviews = reviewsBySubmission.get(submission.id) ?? [];
              return (
                <div
                  key={submission.id}
                  className="space-y-1.5 rounded-md border border-border bg-card p-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <SubmissionStatusBadge status={submission.status} />
                      <Badge variant="outline">
                        自报：{selfReportedLabel(submission.self_reported_result)}
                      </Badge>
                      {submission.submission_external_id ? (
                        <span className="text-muted-foreground">
                          提交编号 {submission.submission_external_id}
                        </span>
                      ) : null}
                    </div>
                    <span className="text-muted-foreground">
                      提交时间 {formatDateTime(submission.submitted_at)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={submission.submission_url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      查看提交凭证
                      <ExternalLink className="size-3" />
                    </a>
                    <span className="text-muted-foreground">
                      登记于 {formatDateTime(submission.created_at)}
                    </span>
                  </div>
                  {reviews.length === 0 ? (
                    <p className="text-muted-foreground">尚未审核，请等待教练核实 OJ 结果。</p>
                  ) : (
                    <div className="space-y-1.5 border-t border-border pt-1.5">
                      {reviews.map((review) => (
                        <div key={review.id} className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <ReviewDecisionBadge decision={review.decision} />
                            <span className="text-muted-foreground">
                              审核于 {formatDateTime(review.created_at)}
                            </span>
                          </div>
                          <p className="text-muted-foreground">
                            {review.comment && review.comment.length > 0
                              ? review.comment
                              : "教练未填写评语"}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {availability.allowed ? (
          <details className="group rounded-md border">
            <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-primary hover:bg-muted">
              {submissions.length ? "登记新的提交" : "登记提交"}
            </summary>
            <RegisterSubmissionForm
              assignmentId={assignmentId}
              itemId={item.id}
              itemTitle={item.title_snapshot}
            />
          </details>
        ) : (
          <Alert variant="info" title="当前不可登记提交">
            {availability.reason ?? "该任务当前不接受新的提交。"}
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
