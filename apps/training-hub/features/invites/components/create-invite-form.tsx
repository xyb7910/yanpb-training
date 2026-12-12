"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Ticket } from "lucide-react";
import {
  Alert,
  Button,
  FormField,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@yanpb/ui";
import {
  CLASS_ROLE_LABELS,
  ORG_ROLE_LABELS,
  type ClassRoleName,
  type OrgRoleName,
} from "@yanpb/shared-types";
import { assignableClassRoles, assignableOrgRoles } from "@yanpb/auth-helpers";
import { createInviteAction } from "@/features/invites/actions";
import { IDLE_INVITE_FORM_STATE } from "@/features/invites/types";
import { InviteCodeCard } from "@/features/invites/components/invite-code-card";

export type InviteClassOption = { id: string; name: string; code: string };

export function CreateInviteForm({
  orgSlug,
  orgId,
  actorRole,
  classes,
}: {
  orgSlug: string;
  orgId: string;
  actorRole: OrgRoleName;
  classes: InviteClassOption[];
}) {
  const orgRoleOptions = (assignableOrgRoles(actorRole) as OrgRoleName[]).filter(
    (role) => role !== "owner",
  );
  const classRoleOptions = assignableClassRoles(actorRole);
  // Safest defaults: invite as student unless that is not assignable.
  const defaultOrgRole = orgRoleOptions.includes("student")
    ? "student"
    : (orgRoleOptions[0] ?? "student");
  const defaultClassRole = classRoleOptions.includes("student")
    ? "student"
    : (classRoleOptions[0] ?? "student");

  const [scope, setScope] = useState<"org" | "class">("org");
  const [role, setRole] = useState<string>(defaultOrgRole);
  const [classId, setClassId] = useState<string>("");
  const [state, formAction, pending] = useActionState(createInviteAction, IDLE_INVITE_FORM_STATE);

  useEffect(() => {
    if (state.status === "error") toast.error(state.message);
    else if (state.status === "success") toast.success(state.message);
  }, [state]);

  function changeScope(nextScope: "org" | "class") {
    setScope(nextScope);
    setClassId("");
    setRole(nextScope === "org" ? defaultOrgRole : defaultClassRole);
  }

  const roleOptions: string[] = scope === "org" ? orgRoleOptions : classRoleOptions;
  const selectedRole = roleOptions.includes(role) ? role : (roleOptions[0] ?? "");

  return (
    <div className="space-y-4">
      {state.status === "success" ? (
        <InviteCodeCard
          code={state.code}
          scopeLabel={state.scope === "org" ? "加入机构" : `加入班级 ${state.classLabel ?? ""}`}
          roleLabel={
            state.scope === "org"
              ? (ORG_ROLE_LABELS[state.role as OrgRoleName] ?? state.role)
              : (CLASS_ROLE_LABELS[state.role as ClassRoleName] ?? state.role)
          }
          expiresAt={state.expiresAt}
          maxUses={state.maxUses}
        />
      ) : null}

      <form action={formAction} className="space-y-4">
        <input type="hidden" name="orgSlug" value={orgSlug} />
        <input type="hidden" name="orgId" value={orgId} />
        <input type="hidden" name="scope" value={scope} />
        <input type="hidden" name="role" value={selectedRole} />
        {scope === "class" ? <input type="hidden" name="classId" value={classId} /> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="邀请类型" htmlFor="invite-scope">
            <Select
              value={scope}
              onValueChange={(value) => changeScope(value === "class" ? "class" : "org")}
            >
              <SelectTrigger id="invite-scope">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="org">加入机构（机构成员）</SelectItem>
                <SelectItem value="class">加入班级（班级成员）</SelectItem>
              </SelectContent>
            </Select>
          </FormField>

          {scope === "class" ? (
            <FormField label="目标班级" htmlFor="invite-class" required>
              <Select value={classId} onValueChange={setClassId}>
                <SelectTrigger id="invite-class">
                  <SelectValue placeholder="选择班级" />
                </SelectTrigger>
                <SelectContent>
                  {classes.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}（{item.code}）
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          ) : (
            <FormField
              label="邀请角色"
              htmlFor="invite-role"
              hint={roleOptions.length === 0 ? "当前角色无权邀请成员" : undefined}
            >
              <Select
                value={selectedRole}
                onValueChange={setRole}
                disabled={roleOptions.length === 0}
              >
                <SelectTrigger id="invite-role">
                  <SelectValue placeholder="选择角色" />
                </SelectTrigger>
                <SelectContent>
                  {roleOptions.map((option) => (
                    <SelectItem key={option} value={option}>
                      {ORG_ROLE_LABELS[option as OrgRoleName] ?? option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          )}
        </div>

        {scope === "class" ? (
          <FormField label="班级角色" htmlFor="invite-class-role">
            <Select value={selectedRole} onValueChange={setRole}>
              <SelectTrigger id="invite-class-role">
                <SelectValue placeholder="选择角色" />
              </SelectTrigger>
              <SelectContent>
                {classRoleOptions.map((option) => (
                  <SelectItem key={option} value={option}>
                    {CLASS_ROLE_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="最大使用次数"
            htmlFor="invite-max-uses"
            hint="每张码可被兑换的次数上限（1–500）"
          >
            <Input
              id="invite-max-uses"
              name="maxUses"
              type="number"
              min={1}
              max={500}
              defaultValue={1}
              required
            />
          </FormField>
          <FormField label="有效期（天）" htmlFor="invite-expires" hint="最长 90 天">
            <Input
              id="invite-expires"
              name="expiresInDays"
              type="number"
              min={1}
              max={90}
              defaultValue={7}
              required
            />
          </FormField>
        </div>

        {state.status === "error" ? <Alert variant="error">{state.message}</Alert> : null}

        <Button type="submit" disabled={pending || (scope === "class" && !classId)}>
          <Ticket className="size-4" />
          {pending ? "生成中…" : "生成邀请码"}
        </Button>
      </form>
    </div>
  );
}
