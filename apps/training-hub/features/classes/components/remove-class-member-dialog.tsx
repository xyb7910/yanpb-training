import { UserMinus } from "lucide-react";
import { Button } from "@yanpb/ui";
import { ActionDialog } from "@/features/orgs/components/action-dialog";
import { removeClassMemberAction } from "@/features/classes/actions";

/** Removes a member from one class (their organization membership is untouched). */
export function RemoveClassMemberDialog({
  orgSlug,
  classId,
  userId,
  memberName,
}: {
  orgSlug: string;
  classId: string;
  userId: string;
  memberName: string;
}) {
  return (
    <ActionDialog
      trigger={
        <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10">
          <UserMinus className="size-4" />
          移出班级
        </Button>
      }
      title={`将「${memberName}」移出班级`}
      description="仅解除该成员的班级关系，其机构成员身份与历史训练记录不受影响。"
      confirmLabel="确认移出"
      successMessage="成员已移出班级"
      action={removeClassMemberAction}
      hiddenFields={{ orgSlug, classId, userId }}
    />
  );
}
