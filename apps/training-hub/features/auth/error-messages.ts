import { isPostgrestError, toUserMessage } from "@/lib/errors";

/**
 * Supabase Auth 的错误消息是英文的（且未本地化），这里统一映射为中文提示。
 * 数据库 RPC 抛出的错误（PostgrestError）交给 lib/errors 的 toUserMessage 处理。
 */
const AUTH_MESSAGE_RULES: ReadonlyArray<{ pattern: RegExp; message: string }> = [
  { pattern: /invalid login credentials/i, message: "邮箱或密码不正确" },
  { pattern: /email not confirmed/i, message: "邮箱尚未验证，请先查收确认邮件并完成验证" },
  {
    pattern: /user already registered|already been registered|already exists/i,
    message: "该邮箱已注册，请直接登录",
  },
  { pattern: /password should be at least/i, message: "密码长度不符合要求" },
  { pattern: /new password should be different/i, message: "新密码不能与旧密码相同" },
  { pattern: /unable to validate email address|invalid email address/i, message: "邮箱格式不正确" },
  {
    pattern: /for security purposes|rate limit|too many requests/i,
    message: "操作过于频繁，请稍后再试",
  },
  {
    pattern: /signups? not allowed|signup is disabled/i,
    message: "当前未开放注册，请联系平台管理员",
  },
  {
    pattern: /token has expired or is invalid|invalid or has expired|otp_expired/i,
    message: "链接已失效或已过期，请重新申请",
  },
  { pattern: /auth session missing/i, message: "登录状态已失效，请重新登录" },
  { pattern: /user not found/i, message: "账号不存在或已被注销" },
  {
    pattern: /redirect.*not allowed|invalid redirect/i,
    message: "回调地址未在平台配置，请联系管理员",
  },
  {
    pattern: /email.*(sending|sent).*failed|smtp/i,
    message: "邮件发送失败，请联系平台管理员检查邮件服务配置",
  },
];

const GENERIC_AUTH_ERROR = "操作失败，请稍后重试。如持续失败，请联系平台管理员。";

/** 把 Supabase Auth / RPC 错误转成用户可读中文。 */
export function mapAuthError(error: unknown): string {
  if (isPostgrestError(error)) return toUserMessage(error);

  const detail = error instanceof Error ? error.message : typeof error === "string" ? error : "";

  if (detail.includes("缺少 Supabase 环境变量")) {
    return "平台尚未配置 Supabase 连接（缺少环境变量），请联系管理员。";
  }

  for (const rule of AUTH_MESSAGE_RULES) {
    if (rule.pattern.test(detail)) return rule.message;
  }

  // 已经是中文（例如数据库 RPC 的 RAISE EXCEPTION）时直接透出。
  if (/[\u4e00-\u9fa5]/.test(detail)) return detail;

  return GENERIC_AUTH_ERROR;
}

const AUTH_PAGE_PREFIXES = ["/login", "/register", "/forgot-password", "/reset-password"];

/**
 * 登录后的跳转目标必须是站内相对路径，避免开放重定向。
 * 缺省按角色进入工作区（与 middleware 的登录后跳转保持一致）。
 */
export function safeNextPath(next: string | null | undefined): string {
  const fallback = "/workspace";
  if (
    typeof next !== "string" ||
    next.length > 300 ||
    Array.from(next).some((c) => c.charCodeAt(0) < 32)
  )
    return fallback;
  const trimmed = next.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return fallback;
  if (trimmed.includes("\\")) return fallback;
  const path = new URL(trimmed, "https://local.invalid").pathname;
  if (AUTH_PAGE_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix + "/"))) {
    return fallback;
  }
  return trimmed;
}

/** 配置缺失时的统一提示文案。 */
export const SUPABASE_NOT_CONFIGURED_MESSAGE = "账号服务暂时不可用，请稍后重试或联系机构管理员。";
