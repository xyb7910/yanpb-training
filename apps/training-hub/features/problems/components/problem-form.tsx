"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { OjPlatform } from "@yanpb/database-types";
import { OJ_PLATFORM_LABELS } from "@yanpb/shared-types";
import { Alert, Button, FormField, Input, Textarea } from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { createProblemAction } from "../actions";
import { DIFFICULTY_OPTIONS } from "../lib/display";

const selectClassName =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

const URL_EXAMPLES: Record<string, string> = {
  luogu: "https://www.luogu.com.cn/problem/P1001",
  codeforces: "https://codeforces.com/problemset/problem/1900/A",
  atcoder: "https://atcoder.jp/contests/abc300/tasks/abc300_a",
  custom: "https://example.com/problem/1",
};

/**
 * The shared `problemInputSchema` validates the URL against the OJ registry via
 * `parseOjProblemUrl`, which currently recognises luogu / codeforces / atcoder.
 * Other platforms are listed but disabled so the error is explained up front.
 */
const MANUAL_PLATFORM_KEYS = new Set(["luogu", "codeforces", "atcoder"]);

/** Manual problem entry form (unified problem bank). */
export function ProblemForm({ platforms }: { platforms: OjPlatform[] }) {
  const [state, formAction, pending] = useActionState(createProblemAction, IDLE_ACTION_STATE);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;
  const defaultPlatformKey =
    platforms.find((platform) => MANUAL_PLATFORM_KEYS.has(platform.key))?.key ?? "";

  return (
    <form action={formAction} className="space-y-5">
      {state.status === "error" ? (
        <Alert variant="error" title="保存失败">
          {state.message}
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label="OJ 平台"
          htmlFor="platformKey"
          required
          error={fieldErrors?.platformKey}
          hint="当前支持洛谷 / Codeforces / AtCoder 的链接自动校验。"
        >
          <select
            id="platformKey"
            name="platformKey"
            className={selectClassName}
            defaultValue={defaultPlatformKey}
          >
            {platforms.map((platform) => {
              const supported = MANUAL_PLATFORM_KEYS.has(platform.key);
              return (
                <option key={platform.id} value={platform.key} disabled={!supported}>
                  {OJ_PLATFORM_LABELS[platform.key] ?? platform.name}
                  {supported ? "" : "（暂不支持自动校验）"}
                </option>
              );
            })}
          </select>
        </FormField>

        <FormField
          label="原题编号"
          htmlFor="externalId"
          required
          error={fieldErrors?.externalId}
          hint="如 P1001 / 1900A / abc300_a"
        >
          <Input id="externalId" name="externalId" placeholder="P1001" maxLength={60} required />
        </FormField>
      </div>

      <FormField label="题目名称" htmlFor="title" required error={fieldErrors?.title}>
        <Input
          id="title"
          name="title"
          placeholder="题目在题单中展示的名称"
          maxLength={200}
          required
        />
      </FormField>

      <FormField
        label="题目链接"
        htmlFor="url"
        required
        error={fieldErrors?.url}
        hint={`洛谷 / Codeforces / AtCoder 链接会自动校验平台归属。示例：${URL_EXAMPLES.luogu}`}
      >
        <Input
          id="url"
          name="url"
          type="url"
          placeholder="https://www.luogu.com.cn/problem/P1001"
          required
        />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label="原始难度"
          htmlFor="difficultyOriginal"
          error={fieldErrors?.difficultyOriginal}
          hint="平台原始难度，如「普及+/提高」、CF 1900"
        >
          <Input
            id="difficultyOriginal"
            name="difficultyOriginal"
            maxLength={40}
            placeholder="普及+/提高"
          />
        </FormField>

        <FormField
          label="内部难度（1–10）"
          htmlFor="difficultyInternal"
          error={fieldErrors?.difficultyInternal}
        >
          <select
            id="difficultyInternal"
            name="difficultyInternal"
            className={selectClassName}
            defaultValue=""
          >
            <option value="">未设置</option>
            {DIFFICULTY_OPTIONS.map((level) => (
              <option key={level} value={level}>
                难度 {level} / 10
              </option>
            ))}
          </select>
        </FormField>
      </div>

      <FormField
        label="竞赛标签"
        htmlFor="competitionTags"
        error={fieldErrors?.competitionTags}
        hint="多个标签用逗号分隔，如：CSP-J, NOIP"
      >
        <Input
          id="competitionTags"
          name="competitionTags"
          maxLength={200}
          placeholder="CSP-J, NOIP"
        />
      </FormField>

      <FormField
        label="摘要 / 提示"
        htmlFor="summary"
        error={fieldErrors?.summary}
        hint="仅填写自写摘要或提示，不要粘贴第三方完整题面（版权合规）。"
      >
        <Textarea
          id="summary"
          name="summary"
          rows={4}
          maxLength={1000}
          placeholder="可选：考点、易错点、提示"
        />
      </FormField>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "保存中…" : "保存题目"}
        </Button>
        <Button type="button" variant="outline" asChild>
          <Link href="/coach/problems">取消</Link>
        </Button>
      </div>
    </form>
  );
}
