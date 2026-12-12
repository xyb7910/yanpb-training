import { Ban } from "lucide-react";
import { Button } from "@yanpb/ui";
import { ActionDialog } from "@/features/orgs/components/action-dialog";
import { revokeInviteAction } from "@/features/invites/actions";

/** Revoke one invite (sets `revoked_at`; hash and audit trail are kept). */
export function RevokeInviteDialog({
  orgSlug,
  inviteId,
  codeHint,
}: {
  orgSlug: string;
  inviteId: string;
  codeHint: string;
}) {
  return (
    <ActionDialog
      trigger={
        <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10">
          <Ban className="size-4" />
          撤销
        </Button>
      }
      title={`撤销邀请码「${codeHint}****」`}
      description="撤销后该邀请码立即失效，已兑换的成员不受影响。此操作不可恢复。"
      confirmLabel="确认撤销"
      successMessage="邀请码已撤销"
      action={revokeInviteAction}
      hiddenFields={{ orgSlug, inviteId }}
    />
  );
}
