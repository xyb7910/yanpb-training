"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Alert, Spinner } from "@yanpb/ui";
import type { ActionState } from "@/lib/action-result";
import { exchangeRecoveryCodeAction } from "@/features/auth/actions";

/**
 * 密码重置邮件回跳后，页面 URL 带有一次性 `code`（PKCE）。
 * 服务端组件无法写 Cookie，因此由这里调用 Server Action 换取会话，成功后整页刷新，
 * 服务端即可看到已登录状态并渲染「设置新密码」表单。
 */
export function RecoveryLinkHandler({ code }: { code: string }) {
  const [state, setState] = useState<ActionState>({ status: "idle" });
  const requested = useRef(false);

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;

    let active = true;
    exchangeRecoveryCodeAction(code)
      .then((result) => {
        if (!active) return;
        if (result.status === "success") {
          window.location.replace("/reset-password");
          return;
        }
        setState(result);
      })
      .catch(() => {
        if (!active) return;
        setState({ status: "error", message: "验证重置链接时出错，请重新申请密码重置。" });
      });

    return () => {
      active = false;
    };
  }, [code]);

  if (state.status === "error") {
    return (
      <div className="space-y-3">
        <Alert variant="error" title="重置链接无效">
          {state.message}
        </Alert>
        <p className="text-center text-xs text-muted-foreground">
          请
          <Link href="/forgot-password" className="mx-1 text-primary hover:underline">
            重新申请密码重置
          </Link>
          ，或返回
          <Link href="/login" className="mx-1 text-primary hover:underline">
            登录页
          </Link>
          。
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3 py-6 text-center">
      <Spinner label="正在验证密码重置链接…" />
      <p className="text-xs text-muted-foreground">验证通过后即可设置新密码，请勿关闭本页面。</p>
    </div>
  );
}
