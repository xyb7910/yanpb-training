import { Trash2 } from "lucide-react";
import { Button } from "@yanpb/ui";
import { ActionDialog } from "@/features/orgs/components/action-dialog";
import { removeMemberAction } from "@/features/members/actions";

/**
 * Remove-member confirmation. Server component wrapper so the roster page can
 * render one dialog per row without extra client code.
 */
export function RemoveMemberDialog({
  orgSlug,
  orgId,
  userId,
  memberName,
}: {
  orgSlug: string;
  orgId: string;
  userId: string;
  memberName: string;
}) {
  return (
    <ActionDialog
      trigger={
        <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10">
          <Trash2 className="size-4" />
          移除
        </Button>
      }
      title={`移除成员「${memberName}」`}
      description="移除后该成员将无法访问本机构的数据，其班级成员关系也会失效。该操作会写入审计日志。"
      confirmLabel="确认移除"
      successMessage="成员已移出机构"
      action={removeMemberAction}
      hiddenFields={{ orgSlug, orgId, userId }}
    />
  );
}
