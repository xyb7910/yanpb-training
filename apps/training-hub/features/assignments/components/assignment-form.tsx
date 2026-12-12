"use client";
import { submitDraft } from "@/lib/submit-form";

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
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: () => void;
  name?: string;
  value: string;
  label: string;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted/60">
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        name={name}
        value={value}
        className="mt-0.5 size-4 accent-primary"
      />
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
  initialVersionId,
  classes,
  students,
  sourceVersions,
  idempotencyKey,
}: {
  orgId: string;
  initialVersionId?: string;
  classes: AssignmentFormClass[];
  students: AssignmentFormStudent[];
  sourceVersions: AssignmentFormVersion[];
  /** 每个表单实例一个幂等键，重试/双击时 DB 侧去重（RPC 的 idempotency_key）。 */
  idempotencyKey: string;
}) {
  const [state, formAction, isPending] = useActionState(createAssignmentAction, IDLE_ACTION_STATE);
  const [allowLate, setAllowLate] = useState(true);
  const initial = sourceVersions.find((v) => v.versionId === initialVersionId);
  const [sourceVersionId, setSourceVersionId] = useState(initial?.versionId ?? "");
  const [title, setTitle] = useState(initial?.titleSnapshot.slice(0, 120) ?? "");
  const [classIds, setClasses] = useState<string[]>([]);
  const [studentIds, setStudents] = useState<string[]>([]);
  const toggle = (ids: string[], id: string) =>
    ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
  const hasTargets = classIds.length + studentIds.length > 0;
  const [studentQuery, setStudentQuery] = useState("");

  const selectedVersion =
    sourceVersions.find((version) => version.versionId === sourceVersionId) ?? null;
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  const filteredStudents = studentQuery.trim()
    ? students.filter((student) =>
        student.displayName.toLowerCase().includes(studentQuery.trim().toLowerCase()),
      )
    : students;

  return (
    <form action={formAction} onSubmit={submitDraft(formAction)} className="space-y-5">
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
          <CardDescription>
            需要计分或排名？
            <Link
              href={`/coach/contests/new?org=${orgId}&version=${sourceVersionId}`}
              className="text-primary underline"
            >
              创建模拟赛
            </Link>
          </CardDescription>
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
              value={title}
              onChange={(e) => setTitle(e.target.value)}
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
              {ASSIGNMENT_TYPES.filter((t) => t !== "contest").map((type) => (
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
              onChange={(event) => {
                const next = sourceVersions.find((v) => v.versionId === event.target.value);
                if (!title.trim() || title === selectedVersion?.titleSnapshot.slice(0, 120))
                  setTitle(next?.titleSnapshot.slice(0, 120) ?? "");
                setSourceVersionId(event.target.value);
              }}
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
              选择版本后会自动填入任务标题，你也可以自行修改。
            </Alert>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>发布对象</CardTitle>
          <CardDescription>
            选择班级或指定学生，至少选一项。同一学生只会收到一次任务。
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-2">
            <FormField label="目标班级" error={fieldErrors?.class_ids}>
              {classes.length === 0 ? (
                <Alert variant="warning">当前机构还没有可管理的班级，无法按班级发布。</Alert>
              ) : (
                <div className="max-h-56 overflow-y-auto rounded-md border border-border p-1">
                  {classes.map((classRow) => (
                    <CheckboxRow
                      key={classRow.id}
                      checked={classIds.includes(classRow.id)}
                      onChange={() => setClasses((ids) => toggle(ids, classRow.id))}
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
              {studentIds.map((id) => (
                <input type="hidden" key={id} name="student_ids" value={id} />
              ))}
              {studentIds.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {students
                    .filter((s) => studentIds.includes(s.id))
                    .map((s) => (
                      <button
                        type="button"
                        key={s.id}
                        className="rounded-md bg-primary/10 px-2 py-1 text-xs text-primary"
                        aria-label={`移除${s.displayName}`}
                        onClick={() => setStudents((ids) => toggle(ids, s.id))}
                      >
                        {s.displayName} ×
                      </button>
                    ))}
                </div>
              )}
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
                        checked={studentIds.includes(student.id)}
                        onChange={() => setStudents((ids) => toggle(ids, student.id))}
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

      {state.status === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}，请修改后重试。
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="ghost" asChild>
          <Link href={`/coach/assignments?org=${orgId}`}>取消</Link>
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Info className="size-3.5" />
            {hasTargets
              ? `已选 ${classIds.length} 个班级，另指定 ${studentIds.length} 名学生`
              : "请先选择班级或学生"}
          </span>
          <Button
            type="submit"
            name="submit_mode"
            value="draft"
            variant="outline"
            disabled={isPending || !selectedVersion || !hasTargets}
          >
            保存草稿
          </Button>
          <Button
            type="submit"
            name="submit_mode"
            value="publish"
            disabled={isPending || !selectedVersion || !hasTargets}
          >
            <ClipboardList className="size-4" />
            {isPending ? "创建中…" : "创建并发布"}
          </Button>
        </div>
      </div>
    </form>
  );
}
