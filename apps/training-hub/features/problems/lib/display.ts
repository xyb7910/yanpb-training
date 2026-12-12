import { OJ_PLATFORM_LABELS } from "@yanpb/shared-types";

/** Human label for an OJ platform key, falling back to the registry name. */
export function ojPlatformLabel(
  key: string | null | undefined,
  fallbackName?: string | null,
): string {
  if (key && OJ_PLATFORM_LABELS[key]) return OJ_PLATFORM_LABELS[key];
  return fallbackName ?? key ?? "未知平台";
}

/** Human label for the internal 1–10 difficulty scale. */
export function difficultyInternalLabel(value: number | null | undefined): string {
  if (value === null || value === undefined) return "未设置";
  return `难度 ${value} / 10`;
}

/** Difficulty select options (1–10). */
export const DIFFICULTY_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
