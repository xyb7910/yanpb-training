"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@yanpb/ui";
import { ORG_ROLE_LABELS, type OrgRoleName } from "@yanpb/shared-types";
import type { ActionState } from "@/lib/action-result";
import { changeMemberRoleAction } from "@/features/members/actions";

const IDLE_STATE: ActionState = { status: "idle" };

/**
 * Inline organization role editor. Options are pre-filtered by
 * `assignableOrgRoles(actorRole)` on the server; the action re-validates and
 * the RPC/RLS is the final authority.
 */
export function MemberRoleControl({
  orgSlug,
  orgId,
  userId,
  currentRole,
  options,
}: {
  orgSlug: string;
  orgId: string;
  userId: string;
  currentRole: OrgRoleName;
  options: readonly OrgRoleName[];
}) {
  const [role, setRole] = useState<OrgRoleName>(currentRole);
  const [state, formAction, pending] = useActionState(changeMemberRoleAction, IDLE_STATE);

  useEffect(() => {
    if (state.status === "success") toast.success(state.message ?? "成员角色已更新");
    else if (state.status === "error") toast.error(state.message);
  }, [state]);

  // Keep the select in sync after the server revalidates the roster.
  useEffect(() => {
    setRole(currentRole);
  }, [currentRole]);

  const changed = role !== currentRole;

  return (
    <form action={formAction} className="flex items-center gap-1.5">
      <input type="hidden" name="orgSlug" value={orgSlug} />
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="role" value={role} />
      <Select value={role} onValueChange={(value) => setRole(value as OrgRoleName)}>
        <SelectTrigger className="h-8 w-36 text-xs" aria-label="变更成员角色">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {ORG_ROLE_LABELS[option]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        type="submit"
        size="sm"
        variant={changed ? "default" : "outline"}
        disabled={pending || !changed}
      >
        {pending ? "保存中…" : "保存"}
      </Button>
    </form>
  );
}
