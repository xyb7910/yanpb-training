"use client";
import { submitDraft } from "@/lib/submit-form";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { Info, Trophy } from "lucide-react";
import {
  SCOREBOARD_VISIBILITIES,
  SCOREBOARD_VISIBILITY_LABELS,
  SCORING_MODES,
  SCORING_MODE_LABELS,
} from "@yanpb/shared-types";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FormField,
  Input,
  Textarea,
} from "@yanpb/ui";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { formatDateTime } from "@/lib/format";
import { createContestAction } from "../actions";
import { shanghaiDateTimeToIso } from "../datetime";

export type ContestFormClass = { id: string; name: string; term: string | null };
export type ContestFormVersion = {
  versionId: string;
  setTitle: string;
  versionNo: number;
  titleSnapshot: string;
  itemCount: number;
  publishedAt: string | null;
};

const nativeSelectClass =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

function CheckboxRow({
  name,
  value,
  label,
  hint,
}: {
  name: string;
  value: string;
  label: string;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted/60">
      <input type="checkbox" name={name} value={value} className="mt-0.5 size-4 accent-primary" />
      <span className="min-w-0">
        <span className="block truncate">{label}</span>
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </span>
    </label>
  );
}

/**
 * 模拟赛创建表单（服务端表单）。
 * 提交经 Server Action → Zod → `training.create_assignment(p_payload)` → 确保 contest_configs → `publish_assignment`。
 */
export function ContestCreateForm({
  orgId,
  classes,
  sourceVersions,
  defaultStartAt,
  initialVersionId,
  defaultDurationMinutes = 180,
  defaultPointsPerItem = 100,
}: {
  orgId: string;
  classes: ContestFormClass[];
  sourceVersions: ContestFormVersion[];
  defaultStartAt: string;
  initialVersionId?: string;
  defaultDurationMinutes?: number;
  defaultPointsPerItem?: number;
}) {
  const [state, formAction, isPending] = useActionState(createContestAction, IDLE_ACTION_STATE);
  const initial = sourceVersions.find((v) => v.versionId === initialVersionId);
  const [sourceVersionId, setSourceVersionId] = useState(initial?.versionId ?? "");
  const [title, setTitle] = useState(initial?.titleSnapshot.slice(0, 120) ?? "");
  const [startAt, setStartAt] = useState(defaultStartAt);
  const [durationMinutes, setDurationMinutes] = useState(String(defaultDurationMinutes));
  const [allowLate, setAllowLate] = useState(false);

  const selectedVersion =
    sourceVersions.find((version) => version.versionId === sourceVersionId) ?? null;
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  const endAtLabel = useMemo(() => {
    const startIso = shanghaiDateTimeToIso(startAt);
    const minutes = Number.parseInt(durationMinutes, 10);
    if (!startIso || !Number.isFinite(minutes) || minutes <= 0) return "—";
    return formatDateTime(new Date(new Date(startIso).getTime() + minutes * 60 * 1000));
  }, [startAt, durationMinutes]);

  return (
    <form action={formAction} onSubmit={submitDraft(formAction)} className="space-y-5">
      <input type="hidden" name="org_id" value={orgId} />

      {state.status === "error" ? (
        <Alert variant="error" title="创建失败">
          {state.message}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>基本信息</CardTitle>
          <CardDescription>
            比赛标题与说明会展示在教练工作台与学生端（模拟赛与日常训练分开统计）。
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="比赛标题"
            htmlFor="contest-title"
            required
            error={fieldErrors?.title}
            className="sm:col-span-2"
          >
            <Input
              id="contest-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              name="title"
              required
              maxLength={120}
              placeholder="例如：CSP-S 2026 初赛模拟赛 · 第一场"
            />
          </FormField>
          <FormField
            label="比赛说明（可选）"
            htmlFor="contest-description"
            error={fieldErrors?.description}
            className="sm:col-span-2"
          >
            <Textarea
              id="contest-description"
              name="description"
              rows={3}
              maxLength={2000}
              placeholder="给参赛学生的简要说明（可选）"
            />
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>题目来源</CardTitle>
          <CardDescription>
            模拟赛必须基于本机构「已发布」的题单版本；系统会快照题目与分组，来源题单后续改版不影响本场比赛。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <FormField
            label="来源题单版本"
            htmlFor="source-version"
            required
            error={fieldErrors?.source_version_id}
          >
            <select
              id="source-version"
              name="source_version_id"
              required
              value={sourceVersionId}
              onChange={(event) => {
                const next = sourceVersions.find((v) => v.versionId === event.target.value);
                if (!title.trim() || title === selectedVersion?.titleSnapshot.slice(0, 120))
                  setTitle(next?.titleSnapshot.slice(0, 120) ?? "");
                setSourceVersionId(event.target.value);
              }}
              className={nativeSelectClass}
            >
              <option value="">请选择已发布题单版本</option>
              {sourceVersions.map((version) => (
                <option key={version.versionId} value={version.versionId}>
                  {version.setTitle} · v{version.versionNo} · {version.titleSnapshot}（
                  {version.itemCount} 题）
                </option>
              ))}
            </select>
          </FormField>

          {sourceVersions.length === 0 ? (
            <Alert variant="warning" title="当前机构还没有已发布的题单版本">
              请先到「题单」编辑并发布一个版本，再回来创建模拟赛。
            </Alert>
          ) : selectedVersion ? (
            <Alert variant="info" title={`将快照 ${selectedVersion.itemCount} 道题目`}>
              来源：{selectedVersion.setTitle} · v{selectedVersion.versionNo}
              {selectedVersion.publishedAt
                ? ` · 发布于 ${formatDateTime(selectedVersion.publishedAt)}`
                : ""}
            </Alert>
          ) : null}

          <FormField
            label="每题分值（IOI 计分与复盘使用）"
            htmlFor="points-per-item"
            error={fieldErrors?.points_per_item}
            hint="写入 assignment_items.points；ICPC 模式仍按通过题数与罚时排名。"
          >
            <Input
              id="points-per-item"
              name="points_per_item"
              type="number"
              min={0}
              max={1000}
              step={10}
              defaultValue={defaultPointsPerItem}
            />
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>比赛时间与计分规则</CardTitle>
          <CardDescription>
            时间按 Asia/Shanghai 解析；结束时间 = 开始时间 + 比赛时长。
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="开始时间"
            htmlFor="contest-start-at"
            required
            error={fieldErrors?.start_at}
          >
            <Input
              id="contest-start-at"
              name="start_at"
              type="datetime-local"
              required
              value={startAt}
              onChange={(event) => setStartAt(event.target.value)}
            />
          </FormField>
          <FormField
            label="比赛时长（分钟）"
            htmlFor="contest-duration"
            required
            error={fieldErrors?.duration_minutes}
            hint="10 分钟 – 24 小时"
          >
            <Input
              id="contest-duration"
              name="duration_minutes"
              type="number"
              min={10}
              max={1440}
              step={10}
              required
              value={durationMinutes}
              onChange={(event) => setDurationMinutes(event.target.value)}
            />
          </FormField>
          <div className="space-y-1 sm:col-span-2">
            <p className="text-xs text-muted-foreground">
              自动计算的结束时间（仅展示，由服务端二次校验）
            </p>
            <p className="text-sm font-medium tabular-nums">{endAtLabel}</p>
          </div>

          <FormField
            label="计分模式"
            htmlFor="contest-scoring-mode"
            required
            error={fieldErrors?.scoring_mode}
          >
            <select
              id="contest-scoring-mode"
              name="scoring_mode"
              defaultValue="ioi"
              className={nativeSelectClass}
            >
              {SCORING_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {SCORING_MODE_LABELS[mode]}
                </option>
              ))}
            </select>
          </FormField>
          <FormField
            label="罚时（秒）"
            htmlFor="contest-penalty"
            error={fieldErrors?.penalty_seconds}
            hint="ICPC 模式用于同题数排名；默认 1200 秒 = 20 分钟。"
          >
            <Input
              id="contest-penalty"
              name="penalty_seconds"
              type="number"
              min={0}
              max={7200}
              step={60}
              defaultValue={1200}
            />
          </FormField>

          <FormField
            label="榜单可见性"
            htmlFor="contest-scoreboard-visibility"
            required
            error={fieldErrors?.scoreboard_visibility}
          >
            <select
              id="contest-scoreboard-visibility"
              name="scoreboard_visibility"
              defaultValue="participants"
              className={nativeSelectClass}
            >
              {SCOREBOARD_VISIBILITIES.map((visibility) => (
                <option key={visibility} value={visibility}>
                  {SCOREBOARD_VISIBILITY_LABELS[visibility]}
                </option>
              ))}
            </select>
          </FormField>
          <FormField
            label="榜单冻结（秒）"
            htmlFor="contest-freeze"
            error={fieldErrors?.freeze_seconds}
            hint="比赛结束前 X 秒隐藏实时榜单；0 表示不冻结。"
          >
            <Input
              id="contest-freeze"
              name="freeze_seconds"
              type="number"
              min={0}
              max={7200}
              step={60}
              defaultValue={0}
            />
          </FormField>

          <div className="space-y-3 sm:col-span-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="allow_late"
                checked={allowLate}
                onChange={(event) => setAllowLate(event.target.checked)}
                className="size-4 accent-primary"
              />
              允许赛后补交（外部 OJ 凭证补录）
            </label>
            <FormField
              label="补交截止（可选）"
              htmlFor="contest-late-until"
              error={fieldErrors?.late_until_at}
            >
              <Input
                id="contest-late-until"
                name="late_until_at"
                type="datetime-local"
                disabled={!allowLate}
              />
            </FormField>
          </div>

          <FormField
            label="规则说明（Markdown，可选）"
            htmlFor="contest-rules"
            error={fieldErrors?.rules_md}
            className="sm:col-span-2"
            hint="例如：赛制、禁赛规则、提交方式、反作弊说明。"
          >
            <Textarea
              id="contest-rules"
              name="rules_md"
              rows={5}
              maxLength={5000}
              placeholder={"## 比赛规则\n- 比赛期间禁止讨论题解\n- 提交后以 OJ 记录为准"}
            />
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>参赛班级</CardTitle>
          <CardDescription>
            同一学生命中多个班级时只生成一条接收记录（数据库唯一约束去重）；仅可选择你可管理的班级。
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FormField label="参赛班级（多选）" required error={fieldErrors?.class_ids}>
            {classes.length === 0 ? (
              <Alert variant="warning">当前机构还没有可管理的班级，无法发布模拟赛。</Alert>
            ) : (
              <div className="grid max-h-64 gap-1 overflow-y-auto rounded-md border border-border p-1 sm:grid-cols-2">
                {classes.map((classRow) => (
                  <CheckboxRow
                    key={classRow.id}
                    name="class_ids"
                    value={classRow.id}
                    label={classRow.name}
                    hint={classRow.term ?? undefined}
                  />
                ))}
              </div>
            )}
          </FormField>
        </CardContent>
      </Card>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="ghost" asChild>
          <Link href={`/coach/contests?org=${orgId}`}>取消</Link>
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Info className="size-3.5" />
            创建后立即发布并开始倒计时
          </span>
          <Button
            type="submit"
            disabled={isPending || classes.length === 0 || sourceVersions.length === 0}
          >
            <Trophy className="size-4" />
            {isPending ? "创建中…" : "创建并发布比赛"}
          </Button>
        </div>
      </div>
    </form>
  );
}
