"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { ClipboardList, Info } from "lucide-react";
import {
  ASSIGNMENT_TYPE_DESCRIPTIONS,
  ASSIGNMENT_TYPES,
  ASSIGNMENT_TYPE_LABELS,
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
import { createAssignmentAction } from "../actions";

export type AssignmentFormClass = { id: string; name: string; term: string | null };
export type AssignmentFormStudent = { id: string; displayName: string };
export type AssignmentFormVersion = {
  versionId: string;
  setTitle: string;
  versionNo: number;
  titleSnapshot: string;
  publishedAt: string | null;
  itemCount: number;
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
 * 任务创建向导（服务端表单）。
 * 提交经 Server Action → Zod → `training.create_assignment(p_payload)` → 可选 `publish_assignment`。
 */
export function AssignmentForm({
  orgId,
  classes,
  students,
  sourceVersions,
  idempotencyKey,
}: {
  orgId: string;
  classes: AssignmentFormClass[];
  students: AssignmentFormStudent[];
  sourceVersions: AssignmentFormVersion[];
  /** 每个表单实例一个幂等键，重试/双击时 DB 侧去重（RPC 的 idempotency_key）。 */
  idempotencyKey: string;
}) {
  const [state, formAction, isPending] = useActionState(createAssignmentAction, IDLE_ACTION_STATE);
  const [allowLate, setAllowLate] = useState(true);
  const [sourceVersionId, setSourceVersionId] = useState("");
  const [studentQuery, setStudentQuery] = useState("");

  const selectedVersion =
    sourceVersions.find((version) => version.versionId === sourceVersionId) ?? null;
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;
  const hasSourceVersions = sourceVersions.length > 0;
  const filteredStudents = studentQuery.trim()
    ? students.filter((student) =>
        student.displayName.toLowerCase().includes(studentQuery.trim().toLowerCase()),
      )
    : students;

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="org_id" value={orgId} />
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />

      {state.status === "error" ? (
        <Alert variant="error" title="创建失败">
          {state.message}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>基本信息</CardTitle>
          <CardDescription>任务标题与类型决定学生在任务中心的展示方式。</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="任务标题"
            htmlFor="assignment-title"
            required
            error={fieldErrors?.title}
            className="sm:col-span-2"
          >
            <Input
              id="assignment-title"
              name="title"
              required
              maxLength={120}
              placeholder="例如：BFS 专项训练 · 第一周"
            />
          </FormField>

          <FormField
            label="任务类型"
            htmlFor="assignment-type"
            required
            error={fieldErrors?.assignment_type}
          >
            <select
              id="assignment-type"
              name="assignment_type"
              defaultValue="special_training"
              className={nativeSelectClass}
            >
              {ASSIGNMENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {ASSIGNMENT_TYPE_LABELS[type]} — {ASSIGNMENT_TYPE_DESCRIPTIONS[type]}
                </option>
              ))}
            </select>
          </FormField>

          <FormField
            label="任务说明"
            htmlFor="assignment-description"
            error={fieldErrors?.description}
          >
            <Textarea
              id="assignment-description"
              name="description"
              rows={3}
              maxLength={2000}
              placeholder="给学生的训练说明（可选）"
            />
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>题目来源</CardTitle>
          <CardDescription>
            创建时从本机构已发布题单版本快照题目与分组；来源题单后续改版不会影响已发布任务。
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
              value={sourceVersionId}
              onChange={(event) => setSourceVersionId(event.target.value)}
              required
              className={nativeSelectClass}
            >
              <option value="" disabled>
                请选择已发布的题单版本
              </option>
              {sourceVersions.map((version) => (
                <option key={version.versionId} value={version.versionId}>
                  {version.setTitle} · v{version.versionNo} · {version.titleSnapshot}（
                  {version.itemCount} 题）
                </option>
              ))}
            </select>
          </FormField>

          {sourceVersions.length === 0 ? (
            <Alert variant="error" title="当前机构还没有可用的题单版本">
              创建任务需要包含题目的已发布题单版本。请先到「题单」编写并发布版本，再回来创建任务。
            </Alert>
          ) : selectedVersion ? (
            <Alert variant="info" title={`将快照 ${selectedVersion.itemCount} 道题目`}>
              发布后题目内容以快照为准。来源：{selectedVersion.setTitle} · v
              {selectedVersion.versionNo}
              {selectedVersion.publishedAt
                ? ` · 发布于 ${formatDateTime(selectedVersion.publishedAt)}`
                : ""}
            </Alert>
          ) : (
            <Alert variant="warning" title="请选择题单版本">
              数据库要求任务至少包含一道题目；当前迭代暂不提供在线组题，因此必须从已发布题单版本创建。
            </Alert>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>发布对象</CardTitle>
          <CardDescription>
            同一学生命中多个班级时只会生成一条接收记录（数据库唯一约束去重），多个来源可追溯。
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-2">
            <FormField label="目标班级" required error={fieldErrors?.class_ids}>
              {classes.length === 0 ? (
                <Alert variant="warning">当前机构还没有可管理的班级，无法按班级发布。</Alert>
              ) : (
                <div className="max-h-56 overflow-y-auto rounded-md border border-border p-1">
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
          </div>

          <div className="space-y-2">
            <FormField
              label="指定学生（可选）"
              error={fieldErrors?.student_ids}
              hint="用于给跨班/个别学生单独发任务；与班级目标重复的学生会自动去重。"
            >
              <Input
                value={studentQuery}
                onChange={(event) => setStudentQuery(event.target.value)}
                placeholder="搜索学生姓名"
                aria-label="搜索学生姓名"
              />
              {students.length === 0 ? (
                <p className="text-xs text-muted-foreground">可管理班级中还没有学生。</p>
              ) : (
                <div className="max-h-48 overflow-y-auto rounded-md border border-border p-1">
                  {filteredStudents.length === 0 ? (
                    <p className="px-2 py-1.5 text-xs text-muted-foreground">没有匹配的学生。</p>
                  ) : (
                    filteredStudents.map((student) => (
                      <CheckboxRow
                        key={student.id}
                        name="student_ids"
                        value={student.id}
                        label={student.displayName}
                      />
                    ))
                  )}
                </div>
              )}
            </FormField>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>时间与逾期规则</CardTitle>
          <CardDescription>
            时间按 Asia/Shanghai 解析；留空表示发布即开始 / 不设截止。
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField label="开始时间（可选）" htmlFor="start-at" error={fieldErrors?.start_at}>
            <Input id="start-at" name="start_at" type="datetime-local" />
          </FormField>
          <FormField label="截止时间（可选）" htmlFor="due-at" error={fieldErrors?.due_at}>
            <Input id="due-at" name="due_at" type="datetime-local" />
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
              允许逾期提交
            </label>
            <FormField
              label="逾期截止（可选）"
              htmlFor="late-until"
              error={fieldErrors?.late_until_at}
            >
              <Input
                id="late-until"
                name="late_until_at"
                type="datetime-local"
                disabled={!allowLate}
              />
            </FormField>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="ghost" asChild>
          <Link href={`/coach/assignments?org=${orgId}`}>取消</Link>
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Info className="size-3.5" />
            草稿可稍后发布
          </span>
          <Button
            type="submit"
            name="submit_mode"
            value="draft"
            variant="outline"
            disabled={isPending || !hasSourceVersions}
          >
            保存草稿
          </Button>
          <Button
            type="submit"
            name="submit_mode"
            value="publish"
            disabled={isPending || !hasSourceVersions}
          >
            <ClipboardList className="size-4" />
            {isPending ? "创建中…" : "创建并发布"}
          </Button>
        </div>
      </div>
    </form>
  );
}
