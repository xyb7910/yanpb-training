"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Ticket } from "lucide-react";
import { Button } from "@yanpb/ui";
import { formatDateTime } from "@/lib/format";

/**
 * One-time plaintext invite code. Rendered only as the result of the create
 * action — the database stores just the hash, so the code cannot be shown again
 * after refreshing the page.
 */
export function InviteCodeCard({
  code,
  scopeLabel,
  roleLabel,
  expiresAt,
  maxUses,
}: {
  code: string;
  scopeLabel: string;
  roleLabel: string;
  expiresAt: string;
  maxUses: number;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      toast.success("邀请码已复制到剪贴板");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("复制失败，请手动选中邀请码复制");
    }
  }

  return (
    <div className="rounded-lg border border-success/40 bg-success/10 p-4">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-success/15 text-success">
          <Ticket className="size-4.5" />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">新邀请码已生成（仅展示这一次）</p>
            <p className="text-xs text-muted-foreground">
              {scopeLabel} · {roleLabel} · 有效期至 {formatDateTime(expiresAt)} · 最多 {maxUses} 次
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-2 font-mono text-sm break-all select-all">
              {code}
            </code>
            <Button type="button" size="sm" variant="secondary" onClick={handleCopy}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? "已复制" : "复制"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            请立即通过私聊等方式发送给被邀请人。关闭或刷新页面后，邀请码将无法再次查看（数据库仅保存哈希）。
          </p>
        </div>
      </div>
    </div>
  );
}
