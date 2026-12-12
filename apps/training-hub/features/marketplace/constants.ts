import { LICENSE_LABELS, OJ_PLATFORM_LABELS, type LicenseName } from "@yanpb/shared-types";

/** 公开市场每页题单数（与会话无关的固定分页大小）。 */
export const MARKETPLACE_PAGE_SIZE = 12;

/** 市场分类筛选项（来自产品设计：入门 / 基础 / 算法专题 / 竞赛冲刺）。 */
export const MARKETPLACE_CATEGORIES = ["入门", "基础", "算法专题", "竞赛冲刺"] as const;

export const LICENSE_KEYS = ["cc-by-nc-sa-4.0", "cc-by-4.0", "all-rights-reserved"] as const;

export function isLicenseName(value: string): value is LicenseName {
  return (LICENSE_KEYS as readonly string[]).includes(value);
}

const LICENSE_SHORT_LABELS: Record<string, string> = {
  "cc-by-nc-sa-4.0": "CC BY-NC-SA 4.0",
  "cc-by-4.0": "CC BY 4.0",
  "all-rights-reserved": "保留所有权利",
};

/** 卡片上的许可短名。 */
export function licenseShortLabel(value: string | null | undefined): string {
  if (!value) return "许可未声明";
  return LICENSE_SHORT_LABELS[value] ?? value;
}

/** 详情页的许可全称。 */
export function licenseFullLabel(value: string | null | undefined): string {
  if (!value) return "许可未声明";
  return isLicenseName(value) ? LICENSE_LABELS[value] : value;
}

/** OJ 平台展示名。 */
export function platformLabel(key: string | null | undefined, fallbackName?: string | null): string {
  if (key) return OJ_PLATFORM_LABELS[key] ?? fallbackName ?? key;
  return fallbackName ?? "未知平台";
}
