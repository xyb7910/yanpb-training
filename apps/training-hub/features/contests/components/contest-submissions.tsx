import type { AssignmentItem, StudentSubmission } from "@yanpb/database-types";
import {
  OJ_PLATFORM_LABELS,
  SELF_REPORTED_LABELS,
  SUBMISSION_STATUS_LABELS,
  SUBMISSION_STATUS_VARIANTS,
} from "@yanpb/shared-types";
import {
  Badge,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@yanpb/ui";
import { formatDateTime } from "@/lib/format";

/** 提交记录：student_submissions + assignment_items（分步查询后在页面合并）。 */
export function ContestSubmissions({
  submissions,
  items,
  studentNames,
  limitNote,
}: {
  submissions: StudentSubmission[];
  items: AssignmentItem[];
  studentNames: Map<string, string>;
  limitNote?: string;
}) {
  if (submissions.length === 0) {
    return (
      <EmptyState
        title="暂无提交记录"
        description="学生在学生端登记外部 OJ 提交凭证后，这里会实时显示；教练审核通过后计入暂定榜单。"
        className="py-8"
      />
    );
  }

  const itemMap = new Map(items.map((item) => [item.id, item]));

  return (
    <div className="space-y-2">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>学生</TableHead>
            <TableHead className="min-w-44">题目</TableHead>
            <TableHead>自报结果</TableHead>
            <TableHead>审核状态</TableHead>
            <TableHead>提交时间</TableHead>
            <TableHead className="text-right">凭证</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {submissions.map((submission) => {
            const item = itemMap.get(submission.assignment_item_id);
            return (
              <TableRow key={submission.id}>
                <TableCell className="font-medium">
                  {studentNames.get(submission.student_id) ?? submission.student_id.slice(0, 8)}
                </TableCell>
                <TableCell>
                  <div className="flex flex-col">
                    <span className="font-medium">{item?.title_snapshot ?? "已删除题目"}</span>
                    <span className="text-xs text-muted-foreground">
                      {item
                        ? `${OJ_PLATFORM_LABELS[item.platform_key_snapshot] ?? item.platform_key_snapshot} · ${item.external_id_snapshot}`
                        : submission.problem_id.slice(0, 8)}
                    </span>
                  </div>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {SELF_REPORTED_LABELS[submission.self_reported_result]}
                </TableCell>
                <TableCell>
                  <Badge variant={SUBMISSION_STATUS_VARIANTS[submission.status]}>
                    {SUBMISSION_STATUS_LABELS[submission.status]}
                  </Badge>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">{formatDateTime(submission.submitted_at)}</TableCell>
                <TableCell className="text-right">
                  <a
                    href={submission.submission_url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-xs text-primary hover:underline"
                  >
                    {submission.submission_external_id ?? "查看"}
                  </a>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {limitNote ? <p className="text-xs text-muted-foreground">{limitNote}</p> : null}
    </div>
  );
}
