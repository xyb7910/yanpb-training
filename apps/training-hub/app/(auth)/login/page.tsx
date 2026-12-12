import type { Metadata } from "next";
import { Alert } from "@yanpb/ui";
import { AuthBackLinks, AuthCard } from "@/features/auth/auth-card";
import { LoginForm } from "@/features/auth/login-form";
import { safeNextPath } from "@/features/auth/error-messages";

export const metadata: Metadata = {
  title: "登录",
  description: "登录 Yanpb Training Hub，继续管理班级、题单与训练任务。",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reset?: string }>;
}) {
  const params = await searchParams;

  return (
    <AuthCard
      title="登录 Yanpb Training Hub"
      description="使用邮箱与密码登录，继续管理班级、题单与训练任务。"
      footer={<AuthBackLinks />}
    >
      {params.reset === "success" ? (
        <Alert variant="success" title="密码已更新">
          请使用新密码登录。
        </Alert>
      ) : null}
      <LoginForm nextPath={safeNextPath(params.next)} />
    </AuthCard>
  );
}
