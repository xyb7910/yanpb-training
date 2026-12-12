"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import {
  ASSIGNMENT_STATUSES,
  ASSIGNMENT_STATUS_LABELS,
  ASSIGNMENT_TYPES,
  ASSIGNMENT_TYPE_LABELS,
  type AssignmentStatusName,
  type AssignmentTypeName,
} from "@yanpb/shared-types";
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@yanpb/ui";

const ALL = "all";

/** 任务列表筛选（服务端分页，筛选条件写入 searchParams）。 */
export function AssignmentsFilter({
  orgId,
  initial,
}: {
  orgId: string;
  initial: { q?: string; status?: AssignmentStatusName; type?: AssignmentTypeName };
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(initial.q ?? "");
  const [status, setStatus] = useState(initial.status ?? ALL);
  const [type, setType] = useState(initial.type ?? ALL);

  function submit() {
    const params = new URLSearchParams({ org: orgId });
    if (q.trim()) params.set("q", q.trim());
    if (status !== ALL) params.set("status", status);
    if (type !== ALL) params.set("type", type);
    startTransition(() => router.push(`/coach/assignments?${params.toString()}`));
  }

  return (
    <form
      className="flex flex-col gap-2 sm:flex-row sm:items-center"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="搜索任务标题"
          className="pl-9"
          aria-label="搜索任务标题"
        />
      </div>
      <Select value={status} onValueChange={setStatus}>
        <SelectTrigger className="sm:w-40" aria-label="按状态筛选">
          <SelectValue placeholder="全部状态" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>全部状态</SelectItem>
          {ASSIGNMENT_STATUSES.map((value) => (
            <SelectItem key={value} value={value}>
              {ASSIGNMENT_STATUS_LABELS[value]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={type} onValueChange={setType}>
        <SelectTrigger className="sm:w-40" aria-label="按类型筛选">
          <SelectValue placeholder="全部类型" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>全部类型</SelectItem>
          {ASSIGNMENT_TYPES.map((value) => (
            <SelectItem key={value} value={value}>
              {ASSIGNMENT_TYPE_LABELS[value]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "筛选中…" : "筛选"}
      </Button>
    </form>
  );
}
