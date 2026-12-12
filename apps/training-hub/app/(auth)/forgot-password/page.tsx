import type { Metadata } from "next";
import { AuthBackLinks, AuthCard } from "@/features/auth/auth-card";
import { ForgotPasswordForm } from "@/features/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "忘记密码",
  description: "通过注册邮箱重置 Yanpb Training Hub 账号密码。",
};

export default function ForgotPasswordPage() {
  return (
    <AuthCard
      title="找回密码"
      description="填写注册邮箱，我们会发送一封包含重置链接的邮件。"
      footer={<AuthBackLinks />}
    >
      <ForgotPasswordForm />
    </AuthCard>
  );
}
