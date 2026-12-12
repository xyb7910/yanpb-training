import { z } from "zod";
import { passwordSchema } from "@yanpb/shared-validation";

/** 重置密码表单（登录用户已有 session 时设置新密码）。 */
export const resetPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string().min(1, "请再次输入新密码"),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "两次输入的新密码不一致",
  });

/** 通过邮件链接回跳时交换 PKCE code 的入参。 */
export const recoveryCodeSchema = z.string().trim().min(10, "重置凭证无效").max(2048);
