"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rememberOrg } from "@/lib/auth/preference";
import { requireUser } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import {
  forgotPasswordSchema,
  loginSchema,
  parseForm,
  registerSchema,
} from "@yanpb/shared-validation";
import { actionError, actionSuccess, type ActionState } from "@/lib/action-result";
import { getAppUrl, hasSupabaseEnv } from "@/lib/env";
import { createServerClient } from "@/lib/supabase/server";
import {
  mapAuthError,
  safeNextPath,
  SUPABASE_NOT_CONFIGURED_MESSAGE,
} from "@/features/auth/error-messages";
import { recoveryCodeSchema, resetPasswordSchema } from "@/features/auth/schemas";

/**
 * 登录：邮箱 + 密码。
 * 成功后跳回 `next`（仅允许站内相对路径），否则按角色进入工作区。
 */
export async function loginAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!hasSupabaseEnv()) return actionError(SUPABASE_NOT_CONFIGURED_MESSAGE);

  const parsed = parseForm(formData, loginSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const supabase = await createServerClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) return actionError(mapAuthError(error));

  redirect(safeNextPath(parsed.data.next));
}

/**
 * 注册：创建 Supabase Auth 用户，display_name 写入 user metadata（由数据库触发器同步到 profiles）。
 * - 若项目开启了邮箱确认：signUp 不返回 session，提示用户查收确认邮件。
 * - 若已直接登录且填写了邀请码：调用 public.redeem_invite 加入机构。
 */
export async function registerAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!hasSupabaseEnv()) return actionError(SUPABASE_NOT_CONFIGURED_MESSAGE);

  const parsed = parseForm(formData, registerSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const supabase = await createServerClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: { display_name: parsed.data.displayName } },
  });

  if (error) return actionError(mapAuthError(error));

  const inviteCode = parsed.data.inviteCode?.trim();

  // 未返回 session ⇒ 项目开启了邮箱确认，用户需先验证邮箱。
  if (!data.session) {
    return actionSuccess(
      inviteCode
        ? "注册成功。请查收确认邮件并完成邮箱验证；登录后可再次输入邀请码加入机构。"
        : "注册成功。请查收确认邮件并完成邮箱验证后再登录。",
    );
  }

  if (inviteCode) {
    const { data: joined, error: inviteError } = await supabase.rpc("redeem_invite", {
      p_code: inviteCode,
    });
    if (inviteError) {
      return actionError(`账号已创建，但邀请码兑换失败：${mapAuthError(inviteError)}`, {
        createdAccount: ["请在训练中心重新输入邀请码"],
      });
    }
    if (joined) await rememberOrg(data.session.user.id, joined);
  }

  redirect(safeNextPath(String(formData.get("next") ?? "")));
}

/** 忘记密码：发送密码重置邮件，回跳地址固定为 /reset-password。 */
export async function forgotPasswordAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!hasSupabaseEnv()) return actionError(SUPABASE_NOT_CONFIGURED_MESSAGE);

  const parsed = parseForm(formData, forgotPasswordSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const supabase = await createServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${getAppUrl()}/reset-password`,
  });

  if (error) return actionError(mapAuthError(error));

  // 不暴露邮箱是否存在，统一返回成功提示。
  return actionSuccess("如果该邮箱已注册，密码重置邮件已发送，请查收（也请检查垃圾邮件箱）。");
}

/** 重置密码：校验恢复链接建立的 session 后更新密码。 */
export async function resetPasswordAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!hasSupabaseEnv()) return actionError(SUPABASE_NOT_CONFIGURED_MESSAGE);

  const parsed = parseForm(formData, resetPasswordSchema);
  if (!parsed.success) return actionError(parsed.message, parsed.fieldErrors);

  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return actionError("重置链接已失效或当前未登录，请重新申请密码重置。");
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return actionError(mapAuthError(error));

  redirect("/student/home");
}

/**
 * 把邮件回跳里的一次性 code 交换为 Cookie 会话（PKCE 流程）。
 * 由 /reset-password 的客户端组件在页面加载后调用，成功后刷新页面即可看到设置新密码表单。
 */
export async function exchangeRecoveryCodeAction(rawCode: string): Promise<ActionState> {
  if (!hasSupabaseEnv()) return actionError(SUPABASE_NOT_CONFIGURED_MESSAGE);

  const parsed = recoveryCodeSchema.safeParse(rawCode);
  if (!parsed.success) return actionError("重置凭证无效，请重新申请密码重置。");

  const supabase = await createServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(parsed.data);
  if (error) return actionError(mapAuthError(error));

  return actionSuccess("重置链接已验证，请设置新密码。");
}

export async function redeemInvite(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { user } = await requireUser();
  const code = z.string().trim().min(1).max(64).safeParse(form.get("code"));
  if (!code.success) return actionError("请填写有效的邀请码。");
  const supabase = await createServerClient();
  const { data: joined, error } = await supabase.rpc("redeem_invite", { p_code: code.data });
  if (error)
    return actionError(
      error.code === "22023" ? "邀请码无效或已过期，请向教练索取新码。" : mapAuthError(error),
    );
  if (joined) await rememberOrg(user.id, joined);
  revalidatePath("/student", "layout");
  return actionSuccess("已加入。你可以在机构菜单中查看成员身份。");
}
