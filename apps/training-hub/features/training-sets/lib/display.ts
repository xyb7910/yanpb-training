import {
  PUBLICATION_STATUS_LABELS,
  PUBLICATION_STATUS_VARIANTS,
  VERSION_STATUS_LABELS,
  VISIBILITY_LABELS,
  type PublicationStatusName,
  type VersionStatusName,
  type VisibilityName,
} from "@yanpb/shared-types";

export type BadgeVariant =
  "default" | "secondary" | "success" | "warning" | "outline" | "destructive";

export function visibilityLabel(visibility: VisibilityName | string): string {
  return VISIBILITY_LABELS[visibility as VisibilityName] ?? visibility;
}

export function visibilityVariant(visibility: VisibilityName | string): BadgeVariant {
  if (visibility === "public") return "success";
  if (visibility === "team") return "outline";
  return "secondary";
}

export function versionStatusLabel(status: VersionStatusName | string): string {
  return VERSION_STATUS_LABELS[status as VersionStatusName] ?? status;
}

export function versionStatusVariant(status: VersionStatusName | string): BadgeVariant {
  if (status === "published") return "success";
  if (status === "draft") return "secondary";
  return "outline";
}

export function publicationStatusLabel(status: PublicationStatusName | string): string {
  return PUBLICATION_STATUS_LABELS[status as PublicationStatusName] ?? status;
}

export function publicationStatusVariant(status: PublicationStatusName | string): BadgeVariant {
  return PUBLICATION_STATUS_VARIANTS[status as PublicationStatusName] ?? "outline";
}

/** Short checksum preview for the version info card. */
export function shortChecksum(checksum: string | null | undefined): string {
  if (!checksum) return "—";
  return checksum.length > 12 ? `${checksum.slice(0, 12)}…` : checksum;
}

export function setStatusLabel(status: string): string {
  if (status === "active") return "使用中";
  if (status === "archived") return "已归档";
  return status;
}
