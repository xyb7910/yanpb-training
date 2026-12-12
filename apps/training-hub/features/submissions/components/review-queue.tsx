"use client";
import { submitDraft } from "@/lib/submit-form";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ExternalLink, History, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import {
  REVIEW_DECISIONS,
  REVIEW_DECISION_LABELS,
  SELF_REPORTED_LABELS,
  SUBMISSION_STATUS_LABELS,
  SUBMISSION_STATUS_VARIANTS,
} from "@yanpb/shared-types";
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  FormField,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { formatDateTime } from "@/lib/format";
import { reviewSubmissionAction } from "../actions";
import type { ReviewHistoryEntry, SubmissionQueueItem } from "../queries";

const DECISION_VARIANTS: Record<
  ReviewHistoryEntry["decision"],
  "success" | "warning" | "destructive"
> = {
  verified_accepted: "success",
  verified_partial: "warning",
  rejected: "destructive",
};

/** 待审队列表格 + 审核 Dialog。 */
export function ReviewQueue({
  rows,
  canReview,
}: {
  rows: SubmissionQueueItem[];
  canReview: boolean;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="min-w-36">学生</TableHead>
          <TableHead className="min-w-44">任务</TableHead>
          <TableHead className="min-w-48">题目</TableHead>
          <TableHead>提交凭证</TableHead>
          <TableHead>自报结果</TableHead>
          <TableHead className="min-w-36">提交时间</TableHead>
          <TableHead>状态</TableHead>
          <TableHead className="sticky right-0 bg-card text-right">操作</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          return (
            <TableRow key={row.submission.id}>
              <TableCell className="font-medium">{row.studentName}</TableCell>
              <TableCell>
                <Link
                  href={`/coach/assignments/${row.submission.assignment_id}?org=${row.submission.org_id}`}
                  className="line-clamp-2 text-sm transition-colors hover:text-primary"
                >
                  {row.assignmentTitle}
                </Link>
              </TableCell>
              <TableCell>
                <p className="line-clamp-2 text-sm">{row.itemTitle}</p>
                <p className="text-xs text-muted-foreground">{row.itemLabel}</p>
              </TableCell>
              <TableCell>
                <a
                  href={row.submission.submission_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                >
                  查看提交
                  <ExternalLink className="size-3" />
                </a>
                {row.submission.submission_external_id ? (
                  <p className="text-xs text-muted-foreground">
                    #{row.submission.submission_external_id}
                  </p>
                ) : null}
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {SELF_REPORTED_LABELS[row.submission.self_reported_result]}
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {formatDateTime(row.submission.submitted_at)}
              </TableCell>
              <TableCell>
                <Badge variant={SUBMISSION_STATUS_VARIANTS[row.submission.status]}>
                  {SUBMISSION_STATUS_LABELS[row.submission.status]}
                </Badge>
              </TableCell>
              <TableCell className="sticky right-0 bg-card text-right">
                <ReviewDialog row={row} canReview={canReview} />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function ReviewDialog({ row, canReview }: { row: SubmissionQueueItem; canReview: boolean }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(reviewSubmissionAction, IDLE_ACTION_STATE);
  const pendingReview = row.submission.status === "pending_review";

  useEffect(() => {
    if (state.status === "success") {
      toast.success(state.message ?? "审核已提交");
      setOpen(false);
      router.refresh();
    }
  }, [state, router]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant={pendingReview ? "default" : "outline"}>
          {pendingReview ? "审核" : "查看"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>审核提交</DialogTitle>
          <DialogDescription>
            {row.studentName} · {row.assignmentTitle}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2 rounded-md border border-border bg-muted/20 p-3 text-sm sm:grid-cols-2">
          <Info label="题目">{row.itemTitle}</Info>
          <Info label="题目定位">{row.itemLabel}</Info>
          <Info label="学生自报">{SELF_REPORTED_LABELS[row.submission.self_reported_result]}</Info>
          <Info label="提交时间">{formatDateTime(row.submission.submitted_at)}</Info>
          <div className="sm:col-span-2">
            <a
              href={row.submission.submission_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
            >
              打开提交凭证
              <ExternalLink className="size-3.5" />
            </a>
          </div>
        </div>

        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <History className="size-4 text-muted-foreground" />
            审核历史（只读）
          </p>
          {row.reviews.length === 0 ? (
            <p className="text-xs text-muted-foreground">尚无审核记录。</p>
          ) : (
            <ul className="max-h-48 space-y-2 overflow-y-auto">
              {row.reviews.map((review) => (
                <li key={review.id} className="rounded-md border border-border bg-card p-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={DECISION_VARIANTS[review.decision]}>
                      {REVIEW_DECISION_LABELS[review.decision]}
                    </Badge>
                    {review.score !== null ? (
                      <span className="tabular-nums">分数 {review.score}</span>
                    ) : null}
                    <span className="text-muted-foreground">
                      {review.reviewerName} · {formatDateTime(review.created_at)}
                    </span>
                  </div>
                  {review.comment ? (
                    <p className="mt-1 text-muted-foreground">{review.comment}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        {pendingReview ? (
          canReview ? (
            <form action={formAction} onSubmit={submitDraft(formAction)} className="space-y-3">
              <input type="hidden" name="submissionId" value={row.submission.id} />
              <input type="hidden" name="assignment_id" value={row.submission.assignment_id} />
              {state.status === "error" ? (
                <Alert variant="error" title="审核失败">
                  {state.message}
                </Alert>
              ) : null}
              <FormField
                label="审核结论"
                htmlFor={`decision-${row.submission.id}`}
                required
                error={state.status === "error" ? state.fieldErrors?.decision : undefined}
              >
                <select
                  id={`decision-${row.submission.id}`}
                  name="decision"
                  defaultValue=""
                  required
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <option value="" disabled>
                    核对凭证后选择结论
                  </option>
                  {REVIEW_DECISIONS.map((decision) => (
                    <option key={decision} value={decision}>
                      {REVIEW_DECISION_LABELS[decision]}
                    </option>
                  ))}
                </select>
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField
                  label="分数（可选）"
                  htmlFor={`score-${row.submission.id}`}
                  hint="0–1000，留空表示不记录分数"
                  error={state.status === "error" ? state.fieldErrors?.score : undefined}
                >
                  <Input
                    id={`score-${row.submission.id}`}
                    name="score"
                    type="number"
                    min={0}
                    max={1000}
                    step={1}
                    inputMode="numeric"
                  />
                </FormField>
                <FormField
                  label="备注（可选）"
                  htmlFor={`comment-${row.submission.id}`}
                  error={state.status === "error" ? state.fieldErrors?.comment : undefined}
                >
                  <Textarea
                    id={`comment-${row.submission.id}`}
                    name="comment"
                    rows={2}
                    maxLength={1000}
                    placeholder="给学生看的反馈"
                  />
                </FormField>
              </div>
              <DialogFooter>
                <DialogClose asChild>
                  <Button type="button" variant="outline" disabled={isPending}>
                    取消
                  </Button>
                </DialogClose>
                <Button type="submit" disabled={isPending}>
                  <ShieldCheck className="size-4" />
                  {isPending ? "提交中…" : "提交审核"}
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <Alert variant="info" title="你没有该任务授权班级的审核权限">
              审核操作只能由任务所属机构的教练/助教执行，最终由数据库 RLS 判定。
            </Alert>
          )
        ) : (
          <Alert variant="info" title="该提交已完成审核">
            审核记录只追加、不可修改；如需修正，请让学生重新登记提交。
          </Alert>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm">{children}</p>
    </div>
  );
}
