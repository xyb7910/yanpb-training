"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { UserPlus } from "lucide-react";
import {
  Alert,
  Button,
  FormField,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@yanpb/ui";
import {
  CLASS_ROLE_LABELS,
  CLASS_ROLES,
  ORG_ROLE_LABELS,
  type ClassRoleName,
} from "@yanpb/shared-types";
import type { ActionState } from "@/lib/action-result";
import type { OrgMemberOption } from "@/features/members/queries";
import { addClassMemberAction } from "@/features/classes/actions";

const IDLE_STATE: ActionState = { status: "idle" };

/** Adds an existing organization member to the class with a class role. */
export function AddClassMemberForm({
  orgSlug,
  classId,
  candidates,
}: {
  orgSlug: string;
  classId: string;
  candidates: OrgMemberOption[];
}) {
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState<ClassRoleName>("student");
  const [state, formAction, pending] = useActionState(addClassMemberAction, IDLE_STATE);

  useEffect(() => {
    if (state.status === "success") {
      setUserId("");
      toast.success(state.message ?? "成员已添加到班级");
    } else if (state.status === "error") {
      toast.error(state.message);
    }
  }, [state]);

  if (candidates.length === 0) {
    return (
      <Alert variant="info" title="暂无可添加的成员">
        机构中所有有效成员都已在该班级内。请先到「成员」页邀请新成员加入机构。
      </Alert>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="orgSlug" value={orgSlug} />
      <input type="hidden" name="classId" value={classId} />
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="role" value={role} />

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_180px]">
        <FormField label="选择机构成员" htmlFor="class-member-user">
          <Select value={userId} onValueChange={setUserId}>
            <SelectTrigger id="class-member-user">
              <SelectValue placeholder="选择要加入班级的成员" />
            </SelectTrigger>
            <SelectContent>
              {candidates.map((candidate) => (
                <SelectItem key={candidate.userId} value={candidate.userId}>
                  {candidate.displayName}（{ORG_ROLE_LABELS[candidate.role]}）
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField label="班级角色" htmlFor="class-member-role">
          <Select value={role} onValueChange={(value) => setRole(value as ClassRoleName)}>
            <SelectTrigger id="class-member-role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CLASS_ROLES.map((option) => (
                <SelectItem key={option} value={option}>
                  {CLASS_ROLE_LABELS[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      </div>

      {state.status === "error" ? <Alert variant="error">{state.message}</Alert> : null}

      <Button type="submit" disabled={pending || !userId}>
        <UserPlus className="size-4" />
        {pending ? "添加中…" : "添加成员"}
      </Button>
    </form>
  );
}
