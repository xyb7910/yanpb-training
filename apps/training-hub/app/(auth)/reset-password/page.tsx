import type { Metadata } from "next";
import Link from "next/link";
import { Alert } from "@yanpb/ui";
import { getSession } from "@/lib/auth/session";
import { hasSupabaseEnv } from "@/lib/env";
import { AuthBackLinks, AuthCard } from "@/features/auth/auth-card";
import { SUPABASE_NOT_CONFIGURED_MESSAGE } from "@/features/auth/error-messages";
import { RecoveryLinkHandler } from "@/features/auth/recovery-link-handler";
import { ResetPasswordForm } from "@/features/auth/reset-password-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "重置密码",
  description: "为 Yanpb Training Hub 账号设置新密码。",
  robots: { index: false, follow: false },
};

type ResetSearchParams = {
  code?: string;
  error?: string;
  error_code?: string;
  error_description?: string;
};

function InvalidLinkCard({ title, message }: { title: string; message: string }) {
  return (
    <AuthCard title={title} footer={<AuthBackLinks />}>
      <Alert variant="error" title="无法继续">
        {message}
      </Alert>
      <div className="space-y-2 text-center text-sm">
        <Link href="/forgot-password" className="text-primary hover:underline">
          重新申请密码重置
        </Link>
        <p className="text-xs text-muted-foreground">
          如果多次失败，请联系平台管理员确认邮件服务与回跳地址配置（NEXT_PUBLIC_APP_URL）。
        </p>
      </div>
    </AuthCard>
  );
}

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<ResetSearchParams> }) {
  const params = await searchParams;

  if (!hasSupabaseEnv()) {
    return (
      <AuthCard title="重置密码" footer={<AuthBackLinks />}>
        <Alert variant="warning" title="平台尚未连接数据库">
          {SUPABASE_NOT_CONFIGURED_MESSAGE}
        </Alert>
      </AuthCard>
    );
  }

  // 邮件回跳带一次性 code：先由客户端调用 Server Action 交换会话（PKCE），成功后刷新本页。
  if (params.code) {
    return (
      <AuthCard title="正在验证重置链接" description="验证通过后即可设置新密码，请勿关闭页面。">
        <RecoveryLinkHandler code={params.code} />
      </AuthCard>
    );
  }

  if (params.error) {
    return (
      <InvalidLinkCard
        title="重置密码"
        message={
          params.error_code === "otp_expired"
            ? "重置链接已过期（有效期通常为 1 小时），请重新申请密码重置。"
            : "重置链接无效或已被使用，请重新申请密码重置。"
        }
      />
    );
  }

  const session = await getSession();
  if (!session) {
    return <InvalidLinkCard title="重置密码" message="当前没有有效的重置会话。请通过「忘记密码」重新申请重置邮件。" />;
  }

  return (
    <AuthCard
      title="设置新密码"
      description={`为账号 ${session.user.email ?? "当前账号"} 设置一个新密码。`}
      footer={<AuthBackLinks />}
    >
      <ResetPasswordForm />
    </AuthCard>
  );
}
