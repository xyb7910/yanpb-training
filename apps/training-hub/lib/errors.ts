import type { PostgrestError } from "@supabase/supabase-js";

const CODE_MESSAGES: Record<string, string> = {
  "42501": "没有权限执行该操作",
  "23505": "数据已存在，请检查是否重复",
  "23503": "关联的数据不存在或已被移除",
  "23514": "数据不满足约束条件",
  "22P02": "数据格式不正确",
  PGRST116: "未找到对应记录",
  PGRST301: "登录状态已失效，请重新登录",
  PGRST302: "登录状态已失效，请重新登录",
  "42P01": "数据表不存在，请确认数据库迁移已执行",
};

export function isPostgrestError(error: unknown): error is PostgrestError {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    "message" in error &&
    typeof (error as { message: unknown }).message === "string"
  );
}

/** Maps database / network errors to a user-facing Chinese message. */
export function toUserMessage(error: unknown): string {
  if (typeof error === "string") return error;

  if (isPostgrestError(error)) {
    const mapped = CODE_MESSAGES[error.code];
    if (mapped) return mapped;

    // RAISE EXCEPTION from RPC functions carries a user-readable message.
    if (error.code === "P0001" && error.message) return error.message;
    if (error.code.startsWith("PGRST")) return "请求无法完成，请稍后重试";

    return "操作失败，请稍后重试";
  }

  if (error instanceof Error) {
    if (error.message.includes("缺少 Supabase 环境变量")) {
      return "平台尚未配置 Supabase 连接（缺少环境变量），请联系管理员。";
    }
    if (error.message.includes("fetch failed") || error.message.includes("ENOTFOUND")) {
      return "无法连接数据库，请检查网络或 Supabase 项目状态。";
    }
    return error.message || "操作失败，请稍后重试";
  }

  return "操作失败，请稍后重试";
}

export function logServerError(scope: string, error: unknown) {
  // Server-side structured log; user data is never included here.
  const detail = isPostgrestError(error)
    ? { code: error.code, message: error.message, details: error.details, hint: error.hint }
    : error instanceof Error
      ? { name: error.name, message: error.message }
      : { error };
  console.error(`[${scope}]`, JSON.stringify(detail));
}
