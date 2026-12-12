"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import {
  SUBMISSION_STATUSES,
  SUBMISSION_STATUS_LABELS,
  type SubmissionStatusName,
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

type FilterNavigation = {
  status?: string;
  assignmentId?: string;
  classId?: string;
  q?: string;
};

/** 提交审核队列筛选：学生姓名 / 任务 / 班级 / 状态（服务端分页，条件写入 searchParams）。 */
export function SubmissionsFilter({
  orgId,
  initial,
  options,
}: {
  orgId: string;
  initial: {
    status?: SubmissionStatusName | "all";
    assignmentId?: string;
    classId?: string;
    q?: string;
  };
  options: {
    assignments: Array<{ id: string; title: string }>;
    classes: Array<{ id: string; name: string }>;
  };
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(initial.q ?? "");

  function navigate(next: FilterNavigation) {
    const params = new URLSearchParams({ org: orgId });
    if (next.status === ALL) params.set("status", ALL);
    else if (next.status) params.set("status", next.status);
    if (next.assignmentId && next.assignmentId !== ALL) {
      params.set("assignment", next.assignmentId);
    }
    if (next.classId && next.classId !== ALL) params.set("class", next.classId);
    if (next.q && next.q.trim()) params.set("q", next.q.trim());
    startTransition(() => router.push(`/coach/submissions?${params.toString()}`));
  }

  const status = initial.status ?? ALL;

  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
      <form
        className="relative flex-1"
        onSubmit={(event) => {
          event.preventDefault();
          navigate({
            status,
            assignmentId: initial.assignmentId,
            classId: initial.classId,
            q,
          });
        }}
      >
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="搜索学生姓名"
          className="pl-9"
          aria-label="搜索学生姓名"
        />
      </form>

      <Select
        value={status}
        onValueChange={(value) =>
          navigate({
            status: value,
            assignmentId: initial.assignmentId,
            classId: initial.classId,
            q,
          })
        }
      >
        <SelectTrigger className="lg:w-44" aria-label="按状态筛选">
          <SelectValue placeholder="全部状态" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>全部状态</SelectItem>
          {SUBMISSION_STATUSES.map((value) => (
            <SelectItem key={value} value={value}>
              {SUBMISSION_STATUS_LABELS[value]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={initial.assignmentId ?? ALL}
        onValueChange={(value) =>
          navigate({ status, assignmentId: value, classId: initial.classId, q })
        }
      >
        <SelectTrigger className="lg:w-60" aria-label="按任务筛选">
          <SelectValue placeholder="全部任务" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>全部任务</SelectItem>
          {options.assignments.map((assignment) => (
            <SelectItem key={assignment.id} value={assignment.id}>
              {assignment.title}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={initial.classId ?? ALL}
        onValueChange={(value) =>
          navigate({ status, assignmentId: initial.assignmentId, classId: value, q })
        }
      >
        <SelectTrigger className="lg:w-44" aria-label="按班级筛选">
          <SelectValue placeholder="全部班级" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>全部班级</SelectItem>
          {options.classes.map((classRow) => (
            <SelectItem key={classRow.id} value={classRow.id}>
              {classRow.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={pending}
          onClick={() =>
            navigate({
              status,
              assignmentId: initial.assignmentId,
              classId: initial.classId,
              q,
            })
          }
        >
          {pending ? "筛选中…" : "搜索"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={pending}
          onClick={() => startTransition(() => router.push(`/coach/submissions?org=${orgId}`))}
        >
          重置
        </Button>
      </div>
    </div>
  );
}
