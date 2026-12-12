import { Badge } from "@yanpb/ui";
import {
  CLASS_ROLE_LABELS,
  ORG_ROLE_LABELS,
  type ClassRoleName,
  type OrgRoleName,
} from "@yanpb/shared-types";

type BadgeVariant = "default" | "secondary" | "outline" | "success" | "warning" | "destructive";

const ORG_ROLE_VARIANTS: Record<OrgRoleName, BadgeVariant> = {
  owner: "warning",
  admin: "default",
  coach: "success",
  assistant: "secondary",
  student: "outline",
};

const CLASS_ROLE_VARIANTS: Record<ClassRoleName, BadgeVariant> = {
  instructor: "default",
  assistant: "success",
  student: "outline",
};

/** Organization role pill with a consistent label/variant mapping. */
export function OrgRoleBadge({ role }: { role: OrgRoleName }) {
  return <Badge variant={ORG_ROLE_VARIANTS[role]}>{ORG_ROLE_LABELS[role]}</Badge>;
}

/** Class role pill with a consistent label/variant mapping. */
export function ClassRoleBadge({ role }: { role: ClassRoleName }) {
  return <Badge variant={CLASS_ROLE_VARIANTS[role]}>{CLASS_ROLE_LABELS[role]}</Badge>;
}
