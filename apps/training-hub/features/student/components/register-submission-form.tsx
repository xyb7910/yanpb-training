"use client";

import { useActionState, useEffect, useId, useRef } from "react";
import { submitDraft } from "@/lib/submit-form";
import {
  Alert,
  Button,
  FormField,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@yanpb/ui";
import { SELF_REPORTED_LABELS, SELF_REPORTED_RESULTS } from "@yanpb/shared-types";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
import { registerSubmissionAction } from "../actions";

export type RegisterSubmissionFormProps = {
  assignmentId: string;
  itemId: string;
  itemTitle: string;
};

/**
 * 登记提交表单（客户端组件）：校验在服务端 Zod 完成，写入走 `register_submission` RPC。
 * 学生只能登记自己的提交；验证状态由教练审核决定，表单不提供任何状态字段。
 */
export function RegisterSubmissionForm({
  assignmentId,
  itemId,
  itemTitle,
}: RegisterSubmissionFormProps) {
  const [state, formAction, pending] = useActionState(registerSubmissionAction, IDLE_ACTION_STATE);
  const form = useRef<HTMLFormElement>(null);
  const fieldId = useId();

  useEffect(() => {
    if (state.status === "success") form.current?.reset();
  }, [state]);

  const fieldError = (key: string) =>
    state.status === "error" ? state.fieldErrors?.[key] : undefined;
  const errorMessage = state.status === "error" ? state.message : null;

  return (
    <form
      ref={form}
      action={formAction}
      onSubmit={submitDraft(formAction)}
      className="space-y-3 rounded-md border border-border bg-muted/20 p-3"
    >
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <input type="hidden" name="itemId" value={itemId} />
      <p className="text-xs font-medium text-muted-foreground">登记「{itemTitle}」的提交凭证</p>

      <div className="grid gap-3 sm:grid-cols-2">
        <FormField
          label="提交链接"
          htmlFor={`${fieldId}-url`}
          required
          error={fieldError("url")}
          hint="OJ 提交记录页链接（http/https）"
        >
          <Input
            id={`${fieldId}-url`}
            name="url"
            type="url"
            placeholder="https://www.luogu.com.cn/record/..."
            autoComplete="off"
            required
          />
        </FormField>

        <FormField
          label="提交编号"
          htmlFor={`${fieldId}-external`}
          error={fieldError("externalId")}
          hint="可选，OJ 上的提交 ID，便于教练核对"
        >
          <Input
            id={`${fieldId}-external`}
            name="externalId"
            placeholder="例如 R12345678"
            autoComplete="off"
          />
        </FormField>

        <FormField
          label="自报结果"
          htmlFor={`${fieldId}-result`}
          required
          error={fieldError("result")}
        >
          <Select name="result" defaultValue="accepted">
            <SelectTrigger id={`${fieldId}-result`}>
              <SelectValue placeholder="选择自报结果" />
            </SelectTrigger>
            <SelectContent>
              {SELF_REPORTED_RESULTS.map((result) => (
                <SelectItem key={result} value={result}>
                  {SELF_REPORTED_LABELS[result]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>

        <FormField
          label="提交时间"
          htmlFor={`${fieldId}-submitted`}
          error={fieldError("submittedAt")}
          hint="可选，默认当前时间（北京时间）"
        >
          <Input id={`${fieldId}-submitted`} name="submittedAt" type="datetime-local" />
        </FormField>
      </div>

      {errorMessage ? (
        <Alert variant="error" title="登记失败">
          {errorMessage}
        </Alert>
      ) : null}
      {state.status === "success" ? (
        <Alert variant="success">{state.message ?? "已登记提交。"}</Alert>
      ) : null}

      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "提交中…" : "登记提交"}
        </Button>
        <span className="text-xs text-muted-foreground">
          登记后提交进入「待审核」，由教练核实 OJ 结果。
        </span>
      </div>
    </form>
  );
}
