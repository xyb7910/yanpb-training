import { safeNextPath } from "@/features/auth/error-messages";
import type { Metadata } from "next";
import { AuthBackLinks, AuthCard } from "@/features/auth/auth-card";
import { RegisterForm } from "@/features/auth/register-form";

export const metadata: Metadata = {
  title: "注册",
  description: "注册 Yanpb Training Hub 账号，创建机构或使用邀请码加入已有机构。",
};

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const nextPath = safeNextPath((await searchParams).next);
  return (
    <AuthCard
      title="创建账号"
      description="注册后可创建自己的机构；学生请使用教练提供的邀请码加入已有机构。"
      footer={<AuthBackLinks />}
    >
      <RegisterForm nextPath={nextPath} />
    </AuthCard>
  );
}
