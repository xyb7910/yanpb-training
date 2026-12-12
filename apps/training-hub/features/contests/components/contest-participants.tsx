import { RECIPIENT_STATUS_LABELS, RECIPIENT_STATUS_VARIANTS } from "@yanpb/shared-types";
import type { AssignmentRecipient } from "@yanpb/database-types";
import { Badge, EmptyState, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@yanpb/ui";
import { formatDateTime } from "@/lib/format";

/** 参赛名单：assignment_recipients + profiles（分步查询后在页面合并）。 */
export function ContestParticipants({
  recipients,
  studentNames,
}: {
  recipients: AssignmentRecipient[];
  studentNames: Map<string, string>;
}) {
  if (recipients.length === 0) {
    return (
      <EmptyState
        title="暂无参赛学生"
        description="比赛发布后会按目标班级生成接收人（同一学生跨班只保留一条）。"
        className="py-8"
      />
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-12">#</TableHead>
          <TableHead>学生</TableHead>
          <TableHead>参赛状态</TableHead>
          <TableHead>接收时间</TableHead>
          <TableHead>完成时间</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {recipients.map((recipient, index) => (
          <TableRow key={recipient.id}>
            <TableCell className="text-xs text-muted-foreground tabular-nums">{index + 1}</TableCell>
            <TableCell className="font-medium">
              {studentNames.get(recipient.student_id) ?? recipient.student_id.slice(0, 8)}
            </TableCell>
            <TableCell>
              <Badge variant={RECIPIENT_STATUS_VARIANTS[recipient.status]}>
                {RECIPIENT_STATUS_LABELS[recipient.status]}
              </Badge>
            </TableCell>
            <TableCell className="text-xs text-muted-foreground">{formatDateTime(recipient.assigned_at)}</TableCell>
            <TableCell className="text-xs text-muted-foreground">{formatDateTime(recipient.completed_at)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
